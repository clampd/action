// Main step: get a verified clampd and run `clampd ci init` (doc 11 §5, §6).
import * as core from "@actions/core";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { userInfo } from "node:os";
import path from "node:path";
import { CHECKSUMS, DEFAULT_VERSION } from "./checksums.js";
import {
  CREDENTIALS_SINCE, DASHBOARD_SINCE, JOB_CA_CERT, MARKER, SIGNER, REPO, SUDO, SUDO_ENV, SYSTEM_BIN, childEnv, command,
  credentials, expectedSha, holdsToken, initArgs, takes, parseInputs, parseSecrets, releaseUrl, runnerTokens, sha256,
  swapStored, target,
} from "./lib.js";
import { readRegular } from "./files.js";
import {
  FINALIZE_HINT, SHARED_JOB_WARNING, jobSteps, sharesJob, strayFinalizeSteps, workflowPath,
} from "./workflow.js";

// `input`: written to the child's standard input (`ci init`'s credentials),
// never an argument or a variable.
function run(file, args, env, input) {
  const r = spawnSync(file, args, {
    env, input, stdio: [input === undefined ? "inherit" : "pipe", "inherit", "inherit"],
  });
  if (r.error) throw r.error;
  return r.status;
}

// Files where `actions/checkout` keeps the token (S9, doc 16 §12.7): each
// repository's `.git/config` under the workspace (v4, v5), and
// `$RUNNER_TEMP/git-credentials-*.config` (v6, v7).
function storedCredentials() {
  const out = [];
  const walk = (dir, depth) => {
    let entries;
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (!e.isDirectory() || e.name === "node_modules") continue;
      const p = path.join(dir, e.name);
      if (e.name === ".git") out.push(path.join(p, "config"));
      else if (depth > 0) walk(p, depth - 1);
    }
  };
  const ws = process.env.GITHUB_WORKSPACE;
  if (ws) walk(ws, 3);
  const temp = process.env.RUNNER_TEMP;
  if (temp) {
    for (const f of readdirSync(temp)) {
      if (/^git-credentials-.*\.config$/.test(f)) out.push(path.join(temp, f));
    }
  }
  return out.filter((f) => existsSync(f));
}

// Where else a token could be left for the agent to read.
function otherPlaces() {
  const home = process.env.HOME || "";
  const temp = process.env.RUNNER_TEMP || "";
  const top = temp && existsSync(temp)
    ? readdirSync(temp).map((f) => path.join(temp, f)).filter((f) => {
      try {
        const s = statSync(f);
        return s.isFile() && s.size < 1 << 20;
      } catch {
        return false;
      }
    })
    : [];
  return [path.join(home, ".gitconfig"), path.join(home, ".git-credentials"),
    path.join(home, ".config/gh/hosts.yml"), ...top].filter((f) => existsSync(f));
}

// After `ci init --network --github` (doc 16 §12.2): the agent and later
// steps get the placeholder, Node trusts the job CA, and checkout's stored
// token is replaced; fail if the real token is still where the agent can
// read it (D3).
function networkSetup(token) {
  const marked = JSON.parse(readFileSync(MARKER, "utf8"));
  const placeholder = marked.placeholder;
  if (!/^clampd_placeholder_[0-9a-f]{32}$/.test(placeholder || "")) {
    throw new Error("clampd ci init recorded no placeholder");
  }
  core.setOutput("github-token", placeholder);
  core.exportVariable("GITHUB_TOKEN", placeholder);
  core.exportVariable("GH_TOKEN", placeholder);
  core.exportVariable("NODE_EXTRA_CA_CERTS", JOB_CA_CERT);
  const swapped = [];
  for (const f of storedCredentials()) {
    const { text, changed } = swapStored(readFileSync(f, "utf8"), token, placeholder);
    if (changed) {
      writeFileSync(f, text);
      swapped.push(f);
    }
  }
  const left = [...storedCredentials(), ...otherPlaces()].filter((f) => {
    try {
      return holdsToken(readFileSync(f, "utf8"), token);
    } catch {
      return false;
    }
  });
  if (left.length) {
    throw new Error(`the job's real token is still in ${left.join(", ")}, where the agent could read it; remove it, or check out with persist-credentials: false`);
  }
  return { placeholder, swapped };
}

async function download(version, tgt, token) {
  const url = releaseUrl(version, tgt);
  const want = expectedSha(CHECKSUMS, version, tgt);
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) throw new Error(`download ${url}: HTTP ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  const got = sha256(bytes);
  if (got !== want) throw new Error(`clampd ${version} ${tgt}: checksum ${got}, expected ${want}`);
  const dir = path.join(process.env.RUNNER_TEMP || "/tmp", "clampd-bin");
  mkdirSync(dir, { recursive: true });
  const bin = path.join(dir, "clampd");
  writeFileSync(bin, bytes, { mode: 0o755 });
  // Build provenance from clampd's release workflow, with gh (on every
  // GitHub-hosted runner). The pinned checksum above is the main check.
  const gh = spawnSync("gh", ["attestation", "verify", bin, "--repo", REPO,
    "--signer-workflow", SIGNER], { env: { ...process.env, GH_TOKEN: token }, encoding: "utf8" });
  if (gh.error) {
    core.warning("gh is not installed: the binary's checksum was checked, its build attestation was not");
    return { bin, provenance: "not checked (no gh)" };
  }
  if (gh.status !== 0) {
    throw new Error(`build attestation of clampd ${version} did not verify:\n${gh.stderr}`);
  }
  return { bin, provenance: "verified" };
}

// This job's steps, from the workflow file in the workspace; null when it
// cannot be read, and then nothing is said about them (OI-225).
function thisJobsSteps() {
  const file = workflowPath(process.env.GITHUB_WORKFLOW_REF);
  if (!file || !process.env.GITHUB_WORKSPACE || !process.env.GITHUB_JOB) return null;
  const text = readRegular(path.join(process.env.GITHUB_WORKSPACE, file), 1 << 20);
  return text === null ? null : jobSteps(text.toString("utf8"), process.env.GITHUB_JOB);
}

async function main() {
  const inputs = parseInputs((n) => core.getInput(n));
  const steps = thisJobsSteps();
  // Network mode: a `ci finalize` clampd would refuse, which would end the
  // step that ran it and suspend the job (doc 16 N5).
  if (inputs.network === "on") {
    for (const s of strayFinalizeSteps(steps)) core.warning(`${s}: this step's \`ci finalize\` will be refused: ${FINALIZE_HINT}`);
  }
  const version = inputs.version || DEFAULT_VERSION;
  const tgt = target(process.platform, process.arch);
  let bin;
  let provenance;
  if (inputs.binary) {
    bin = path.resolve(inputs.binary);
    if (!existsSync(bin)) throw new Error(`input binary: ${bin} does not exist`);
    chmodSync(bin, 0o755);
    provenance = "NOT VERIFIED (input binary, for testing)";
    core.warning(`Using ${bin}: a test binary, not a verified clampd release`);
  } else {
    ({ bin, provenance } = await download(version, tgt, core.getInput("token")));
  }

  // Root-owned managed settings where the runner allows it (S6c): the
  // workflow and the repository cannot switch the hook off.
  const system = process.platform === "linux"
    && spawnSync(SUDO, ["-n", "true"], { env: SUDO_ENV, stdio: "ignore" }).status === 0;
  if (!system) {
    core.warning("No passwordless sudo: the hook goes into the job user's Claude Code settings, which other steps in this job could change");
  }
  const network = inputs.network === "on";
  if (network && !system) {
    throw new Error("network: on needs Linux with passwordless sudo (GitHub-hosted runners)");
  }
  if (network && process.env.ACTIONS_ID_TOKEN_REQUEST_URL) {
    // D2: claude-code-action without github_token exchanges this job's
    // OIDC token for a Claude GitHub App token, which the proxy refuses as
    // another credential.
    core.warning("network: on: give the agent this action's github-token output (claude-code-action: `github_token: ${{ steps.<this step's id>.outputs.github-token }}`); a GitHub App token it fetches itself is refused");
  }
  const env = childEnv(process.env, inputs, network ? userInfo() : null);
  const token = core.getInput("token");
  const withToken = !network && token.trim() !== "" && takes(CREDENTIALS_SINCE, version, inputs.binary);
  // `ci init` records the dashboard, and `ci finalize` sends the receipt
  // itself (doc 16 N5). An older clampd does not, so none is sent.
  const withDashboard = inputs.dashboard !== "" && takes(DASHBOARD_SINCE, version, inputs.binary);
  if (inputs.dashboard && !withDashboard) {
    core.warning(`input dashboard needs clampd ${DASHBOARD_SINCE} or later; no receipt is sent`);
  }
  // The job has id-token: write: `ci init --network` then decides its
  // identity tokens, or fails.
  const withIdToken = network && Boolean(process.env.ACTIONS_ID_TOKEN_REQUEST_URL)
    && takes(DASHBOARD_SINCE, version, inputs.binary);
  const c = command(bin, initArgs(inputs, { system, withToken, withDashboard, withIdToken }), env, system);
  const creds = network ? credentials(token, [...parseSecrets(core.getInput("secrets")), ...runnerTokens(process.env)])
    : withToken ? credentials(token, []) : undefined;
  const status = run(c.file, c.args, system ? c.env : { ...c.env }, creds);
  if (status !== 0) throw new Error(`clampd ci init failed (exit ${status})`);
  let net = null;
  if (network) {
    net = networkSetup(token);
    for (const f of net.swapped) core.info(`The token actions/checkout kept in ${f} is now the placeholder`);
  }

  if (sharesJob(steps)) core.warning(SHARED_JOB_WARNING);

  core.saveState("bin", system ? SYSTEM_BIN : bin);
  core.saveState("system", String(system));
  core.saveState("inputs", JSON.stringify(inputs));
  core.saveState("network", String(network));
  core.setOutput("version", inputs.binary ? "test binary" : version);
  core.setOutput("system", String(system));
  await core.summary
    .addRaw(`Clampd ${inputs.binary ? "(test binary)" : version}: provenance ${provenance}; hook ${system ? "root-owned managed settings" : "user settings"}; mode ${inputs.mode}${net ? `; network on, egress ${inputs.egress}, GitHub through the proxy with a placeholder token` : ""}.\n`)
    .write();
}

main().catch((e) => core.setFailed(e.message));
