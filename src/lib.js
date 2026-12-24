// Pure helpers for the action, tested in test/lib.test.js.
import { createHash } from "node:crypto";

export const REPO = "clampd/clampd";
export const SIGNER = "clampd/clampd/.github/workflows/release.yml";
export const SYSTEM_BIN = "/usr/local/lib/clampd/clampd";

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
  return {
    mode: one("mode", ["enforce", "observe"]),
    failOn: one("fail-on", ["block", "deny", "never"]),
    version,
    trustRef,
    artifact,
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
// environment, so they are passed by name, never through a shell.
export const PASSED = [
  "HOME", "PATH", "RUNNER_TEMP", "GITHUB_ACTOR", "GITHUB_EVENT_NAME",
  "GITHUB_EVENT_PATH", "GITHUB_JOB", "GITHUB_OUTPUT", "GITHUB_REPOSITORY",
  "GITHUB_RUN_ATTEMPT", "GITHUB_RUN_ID", "GITHUB_SHA", "GITHUB_STEP_SUMMARY",
  "GITHUB_WORKFLOW", "GITHUB_WORKSPACE",
];

export function childEnv(env, inputs) {
  const out = {};
  for (const k of PASSED) if (env[k] !== undefined) out[k] = env[k];
  out.CLAMPD_MODE = inputs.mode;
  out.CLAMPD_FAIL_ON = inputs.failOn;
  if (inputs.trustRef) out.CLAMPD_TRUST_REF = inputs.trustRef;
  return out;
}

// The command line for a clampd subcommand: through `sudo -n env` when the
// hook is root-owned, so the variables survive sudo's reset.
export function command(bin, args, env, system) {
  if (!system) return { file: bin, args, env };
  const pairs = Object.entries(env).map(([k, v]) => `${k}=${v}`);
  return { file: "sudo", args: ["-n", "/usr/bin/env", "-i", ...pairs, bin, ...args], env: {} };
}

export function artifactName(given, env) {
  if (given) return given;
  const job = (env.GITHUB_JOB || "job").replace(/[^A-Za-z0-9._-]/g, "-");
  return `clampd-evidence-${job}-${env.GITHUB_RUN_ATTEMPT || "1"}`;
}
