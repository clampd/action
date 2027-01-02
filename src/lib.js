// Pure helpers for the action, tested in test/lib.test.js.
import { createHash } from "node:crypto";

export const REPO = "clampd/clampd";
export const SIGNER = "clampd/clampd/.github/workflows/release.yml";
export const SYSTEM_BIN = "/usr/local/lib/clampd/clampd";
// Root-owned, readable by all (doc 16 §10, §11): the run, and the job CA's
// certificate in the system store.
export const MARKER = "/etc/clampd/ci-run.json";
export const JOB_CA_CERT = "/usr/local/share/ca-certificates/clampd-job-ca.crt";
export const MAX_ALLOW_HOSTS = 200;
// sudo by its path, with a fixed PATH: never one the job's PATH names.
export const SUDO = "/usr/bin/sudo";
export const SUDO_ENV = { PATH: "/usr/sbin:/usr/bin:/sbin:/bin" };

// A host for `allow-hosts`, as clampd checks it: a DNS name of two labels or
// more, with an optional leading `*.`; null if it is not one.
export function allowHost(given) {
  const h = String(given).trim().replace(/^\*\./, "").toLowerCase();
  const labels = h.split(".");
  const ok = h.length <= 253 && labels.length >= 2 && /[a-z]/.test(h)
    && labels.every((l) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(l));
  return ok ? h : null;
}

// Every input is checked against a fixed set; nothing reaches a shell.
export function parseInputs(get) {
  const one = (name, allowed) => {
    const v = (get(name) || "").trim();
    if (!allowed.includes(v)) {
      throw new Error(`input ${name}: "${v}" is not one of ${allowed.join(", ")}`);
    }
    return v;
  };
  const version = (get("version") || "").trim();
  if (version && !/^\d+\.\d+\.\d+$/.test(version)) {
    throw new Error(`input version: "${version}" is not a version like 0.2.0`);
  }
  const trustRef = (get("trust-ref") || "").trim();
  if (trustRef && !/^[0-9a-f]{40}$/.test(trustRef)) {
    throw new Error("input trust-ref: give a full 40-character commit id");
  }
  const artifact = (get("artifact-name") || "").trim();
  if (artifact && !/^[A-Za-z0-9._-]{1,100}$/.test(artifact)) {
    throw new Error("input artifact-name: letters, digits, '.', '_' and '-' only");
  }
  const commentOn = (get("comment-on") || "").trim();
  if (commentOn && !/^[1-9][0-9]{0,9}$/.test(commentOn)) {
    throw new Error("input comment-on: an issue or pull request number");
  }
  const network = one("network", ["off", "on"]);
  const egress = one("egress", ["record", "allowlist"]);
  const allowHosts = (get("allow-hosts") || "").split(/[\s,]+/).filter(Boolean).map((h) => {
    const ok = allowHost(h);
    if (!ok) throw new Error(`input allow-hosts: "${h}" is not a host name`);
    return ok;
  });
  if (allowHosts.length > MAX_ALLOW_HOSTS) throw new Error(`input allow-hosts: at most ${MAX_ALLOW_HOSTS}`);
  if (network === "off" && (egress !== "record" || allowHosts.length)) {
    throw new Error("inputs egress and allow-hosts need network: on");
  }
  if (allowHosts.length && egress !== "allowlist") {
    throw new Error("input allow-hosts needs egress: allowlist");
  }
  return {
    network,
    egress,
    allowHosts,
    comment: one("comment", ["on-stop", "always", "never"]),
    commentOn,
    mode: one("mode", ["enforce", "observe"]),
    failOn: one("fail-on", ["block", "deny", "never"]),
    version,
    trustRef,
    artifact,
    // Checked by `ci init --dashboard`: a bad URL fails the step. `ci
    // finalize` sends the receipt itself (doc 16 N5).
    dashboard: (get("dashboard") || "").trim(),
    binary: (get("binary") || "").trim(),
  };
}

export function target(platform, arch) {
  const a = { x64: "x86_64", arm64: "aarch64" }[arch];
  const p = { linux: "unknown-linux-musl", darwin: "apple-darwin" }[platform];
  if (!a || !p) throw new Error(`no clampd build for ${platform}/${arch}`);
  return `${a}-${p}`;
}

export function expectedSha(checksums, version, tgt) {
  const sha = checksums[version]?.[tgt];
  if (!sha) {
    throw new Error(
      `clampd ${version} for ${tgt} has no checksum pinned in this action; use a version this action release lists, or update the action`,
    );
  }
  return sha;
}

export function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

export function releaseUrl(version, tgt) {
  return `https://github.com/${REPO}/releases/download/v${version}/clampd-${version}-${tgt}`;
}

// The variables `clampd ci init` and `ci finalize` read. sudo clears the
// environment, so they are passed by name, never through a shell, and end up
// on sudo's command line: none is a secret or names one. The OIDC request
// variables are not among them: through sudo, clampd reads them as root from
// this step's own environment (doc 16 N5).
export const PASSED = [
  "HOME", "PATH", "RUNNER_TEMP", "GITHUB_ACTOR", "GITHUB_EVENT_NAME",
  "GITHUB_EVENT_PATH", "GITHUB_JOB", "GITHUB_OUTPUT", "GITHUB_REPOSITORY",
  "GITHUB_RUN_ATTEMPT", "GITHUB_RUN_ID", "GITHUB_SHA", "GITHUB_STEP_SUMMARY",
  "GITHUB_WORKFLOW", "GITHUB_WORKSPACE",
];

export function childEnv(env, inputs, user = null) {
  const out = {};
  for (const k of PASSED) if (env[k] !== undefined) out[k] = env[k];
  out.CLAMPD_MODE = inputs.mode;
  out.CLAMPD_FAIL_ON = inputs.failOn;
  if (inputs.trustRef) out.CLAMPD_TRUST_REF = inputs.trustRef;
  // `ci init --network` finds the job's user from what sudo sets, which
  // `env -i` clears: passed on by name (doc 16 §10.1).
  if (inputs.network === "on" && user) {
    out.SUDO_USER = user.username;
    out.SUDO_UID = String(user.uid);
  }
  return out;
}

// The command line for a clampd subcommand: through `sudo -n env` when the
// hook is root-owned, so the variables survive sudo's reset.
export function command(bin, args, env, system) {
  if (!system) return { file: bin, args, env };
  const pairs = Object.entries(env).map(([k, v]) => `${k}=${v}`);
  return { file: SUDO, args: ["-n", "/usr/bin/env", "-i", ...pairs, bin, ...args], env: SUDO_ENV };
}

// The finalize step's inputs; mode and fail-on are the run's own.
export function parseFinalizeInputs(get, run) {
  const p = parseInputs((n) => ({
    mode: run.mode === "observe" ? "observe" : "enforce",
    "fail-on": ["block", "deny", "never"].includes(run.fail_on) ? run.fail_on : "block",
    network: "on",
    egress: "record",
  })[n] ?? get(n));
  return { ...p, network: "on" };
}

// ---- Network mode (doc 16 §12) ----

// The first clampd whose `ci init` takes `--credentials` without network mode.
export const CREDENTIALS_SINCE = "0.3.21";

// The first clampd whose `ci init` takes `--dashboard` and `--id-token`
// (doc 16 N5).
export const DASHBOARD_SINCE = "0.3.22";

// Is this clampd `since` or later? A test binary is the current code.
export function takes(since, version, binary) {
  if (binary) return true;
  const n = (v) => String(v).split(".").map((x) => Number.parseInt(x, 10) || 0);
  const [a, b] = [n(version), n(since)];
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  return true;
}

// `ci init`'s arguments. The real token (and with network on the job's
// secrets) go on its standard input (`credentials`), never here. With network
// off the token is only for fetching the trusted commit's `.clampd/` when the
// checkout kept no credentials (a private repository; clampd-design OI-208).
// `withDashboard`: the `dashboard` input goes to `ci init`, which records it
// for the receipt `ci finalize` sends, and with network on keeps it from the
// job's user. `withIdToken` (network on): the job has `id-token: write`, so
// `ci init` must decide its identity tokens or fail; not a secret.
export function initArgs(inputs, { system = false, withToken = false, withDashboard = false, withIdToken = false } = {}) {
  const dashboard = withDashboard && inputs.dashboard ? ["--dashboard", inputs.dashboard] : [];
  if (inputs.network !== "on") {
    return ["ci", "init", ...(system ? ["--system"] : []), ...(withToken ? ["--credentials"] : []), ...dashboard];
  }
  return ["ci", "init", "--system", "--network", "--github", "--egress", inputs.egress,
    ...inputs.allowHosts.flatMap((h) => ["--allow-host", h]), ...dashboard, ...(withIdToken ? ["--id-token"] : [])];
}

// The job's secret values from the `secrets` input: `${{ toJSON(secrets) }}`
// (an object), a JSON list, or one value per line.
export function parseSecrets(text) {
  const t = String(text || "").trim();
  if (!t) return [];
  let v;
  try {
    v = JSON.parse(t);
  } catch {
    return t.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  }
  const values = Array.isArray(v) ? v : v && typeof v === "object" ? Object.values(v) : [v];
  return values.filter((s) => typeof s === "string" && s.length > 0);
}

// The runner's own tokens in the job's environment (doc 16 N5): the OIDC
// request token and the runtime token (artifacts, cache). In network mode
// they go to the proxy with the job's secrets, on standard input, so a
// request that carries one is refused like any other secret.
const RUNNER_TOKENS = ["ACTIONS_ID_TOKEN_REQUEST_TOKEN", "ACTIONS_RUNTIME_TOKEN"];

export function runnerTokens(env) {
  return RUNNER_TOKENS.map((k) => env[k]).filter((v) => typeof v === "string" && v !== "");
}

export function credentials(token, secrets) {
  return JSON.stringify({ token, secrets });
}

// How `actions/checkout` stores the token (S9, doc 16 §12.7): base64 of
// `x-access-token:<token>` in an `extraheader`.
export function basicOf(token) {
  return Buffer.from(`x-access-token:${token}`).toString("base64");
}

// The file's text with checkout's stored token replaced by the placeholder's.
export function swapStored(text, token, placeholder) {
  const from = basicOf(token);
  if (!token || !text.includes(from)) return { text, changed: false };
  return { text: text.split(from).join(basicOf(placeholder)), changed: true };
}

export function holdsToken(text, token) {
  return Boolean(token) && (text.includes(token) || text.includes(basicOf(token)));
}

// `ci finalize`'s standard output in network mode: the summary, then
// `key=value` outputs after the `<!-- clampd outputs -->` line.
export function splitFinalize(text) {
  const mark = "<!-- clampd outputs -->";
  // The last marker: a summary that quotes it cannot forge outputs.
  const at = text.lastIndexOf(mark);
  const summary = at < 0 ? text : text.slice(0, at);
  const outputs = at < 0 ? [] : text.slice(at + mark.length).split("\n")
    .map((l) => /^([a-z][a-z-]*)=(.*)$/.exec(l.trim())).filter(Boolean).map((m) => [m[1], m[2]]);
  return { summary, outputs };
}

// `ci finalize`'s environment. Run as the step itself (no sudo), it also
// gets the OIDC request variables, for the receipt it sends (doc 16 N5);
// through sudo they are never passed (they would be on the command line),
// and finalize reads them from this step's own environment as root.
export function finalizeEnv(env, inputs, system) {
  const out = childEnv(env, inputs);
  if (!system) {
    for (const k of ["ACTIONS_ID_TOKEN_REQUEST_URL", "ACTIONS_ID_TOKEN_REQUEST_TOKEN"]) {
      if (env[k]) out[k] = env[k];
    }
  }
  return out;
}

// Where the job records that its evidence was uploaded: the manifest's
// sha256. The post step after clampd/action/finalize finds it and uploads
// nothing again; `ci finalize` keeps the bundle it built first, so a
// failed upload is tried again with the same manifest (doc 16 N5).
export function uploadedFile(env) {
  return `${env.RUNNER_TEMP || "/tmp"}/clampd-evidence.uploaded`;
}

// Whether the evidence whose manifest has `digest` was uploaded already
// (`recorded`: the record's text, or null).
export function wasUploaded(recorded, digest) {
  return Boolean(digest) && String(recorded || "").trim() === digest;
}

export function artifactName(given, env) {
  if (given) return given;
  const job = (env.GITHUB_JOB || "job").replace(/[^A-Za-z0-9._-]/g, "-");
  return `clampd-evidence-${job}-${env.GITHUB_RUN_ATTEMPT || "1"}`;
}

// The dashboard reads only artifacts named clampd-evidence*; a custom name
// that is not is still uploaded, with this warning. Null when it is fine.
export function artifactNameWarning(given) {
  if (!given || given.startsWith("clampd-evidence")) return null;
  return `artifact-name "${given}" does not start with clampd-evidence: ` +
    "the evidence is uploaded, but the Clampd dashboard will not read it";
}

// ---- The issue or pull request comment (v0.1.1) ----

// The rows, counts and exception drafts of `clampd ci finalize`'s summary.
export function parseSummary(md) {
  const at = md.lastIndexOf("## Clampd");
  const text = at >= 0 ? md.slice(at) : md;
  const lines = text.split("\n");
  const counts = lines.find((l) => /^\d+ allowed \(/.test(l)) || "";
  const rows = [];
  for (const l of lines) {
    const m = /^\| (.*?) \| (.*?) \| (.*?) \| (.*?) \|$/.exec(l);
    if (!m || m[2] === "Tool" || /^-+$/.test(m[2])) continue;
    rows.push({ verdict: m[1].replace(/\*/g, ""), tool: m[2], call: m[3], rules: m[4] });
  }
  const d = /```toml\n([\s\S]*?)```/.exec(text);
  return { counts, rows, drafts: d ? d[1] : "" };
}

// Text from the agent's calls, which an attacker may have written, as an
// inline code span: no links, HTML, mentions or emphasis survive, and a
// backtick cannot close the span early.
export function code(s, max = 120) {
  // A table cell: clampd escapes `|` as `\|`; escape every one, once.
  let t = String(s).replace(/[\r\n]+/g, " ").replace(/`/g, "\u02cb").replace(/\\\|/g, "|");
  if (t.length > max) t = `${t.slice(0, max - 1)}…`;
  return `\`${t.replace(/\|/g, "\\|") || " "}\``;
}

export function commentBody(parsed, runUrl) {
  const shown = parsed.rows.slice(0, 30);
  const out = ["<!-- clampd-action -->", "### Clampd", "", parsed.counts ? code(parsed.counts, 200) : ""];
  if (shown.length) {
    out.push("", "| | Tool | Call | Rules |", "|---|---|---|---|");
    for (const r of shown) {
      out.push(`| ${r.verdict === "blocked" ? "**blocked**" : "denied"} | ${code(r.tool, 60)} | ${code(r.call)} | ${code(r.rules, 160)} |`);
    }
    if (parsed.rows.length > shown.length) out.push("", `${parsed.rows.length - shown.length} more in the job summary.`);
  }
  if (parsed.drafts) {
    const toml = parsed.drafts.replace(/```/g, "\u02cb\u02cb\u02cb").replace(/@/g, "@\u2060").slice(0, 4000);
    out.push("", "<details><summary>Exception drafts, for a maintainer to review</summary>", "", "```toml", toml.trimEnd(), "```", "", "</details>");
  }
  out.push("", `[The run, its job summary and its evidence](${runUrl})`);
  return out.join("\n");
}

// Where to comment: the issue or pull request the event is about, or the
// `comment-on` input; none for other events.
export function commentTarget(payload, input) {
  if (input) return Number(input);
  const n = payload?.issue?.number ?? payload?.pull_request?.number;
  return Number.isInteger(n) ? n : null;
}

export function shouldComment(mode, parsed) {
  if (mode === "never") return false;
  if (mode === "always") return true;
  return parsed.rows.length > 0;
}
