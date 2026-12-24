// Main step: get a verified clampd and run `clampd ci init` (doc 11 §5, §6).
import * as core from "@actions/core";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { CHECKSUMS, DEFAULT_VERSION } from "./checksums.js";
import {
  SIGNER, REPO, SYSTEM_BIN, childEnv, command, expectedSha, parseInputs,
  releaseUrl, sha256, target,
} from "./lib.js";

function run(file, args, env) {
  const r = spawnSync(file, args, { env, stdio: "inherit" });
  if (r.error) throw r.error;
  return r.status;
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

async function main() {
  const inputs = parseInputs((n) => core.getInput(n));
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
    && spawnSync("sudo", ["-n", "true"], { stdio: "ignore" }).status === 0;
  if (!system) {
    core.warning("No passwordless sudo: the hook goes into the job user's Claude Code settings, which other steps in this job could change");
  }
  const env = childEnv(process.env, inputs);
  const c = command(bin, ["ci", "init", ...(system ? ["--system"] : [])], env, system);
  const status = run(c.file, c.args, system ? c.env : { ...c.env });
  if (status !== 0) throw new Error(`clampd ci init failed (exit ${status})`);

  core.saveState("bin", system ? SYSTEM_BIN : bin);
  core.saveState("system", String(system));
  core.saveState("inputs", JSON.stringify(inputs));
  core.setOutput("version", inputs.binary ? "test binary" : version);
  core.setOutput("system", String(system));
  await core.summary
    .addRaw(`Clampd ${inputs.binary ? "(test binary)" : version}: provenance ${provenance}; hook ${system ? "root-owned managed settings" : "user settings"}; mode ${inputs.mode}.\n`)
    .write();
}

main().catch((e) => core.setFailed(e.message));
