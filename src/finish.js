// `clampd ci finalize`, then upload the evidence (doc 11 §9) and, with the
// `dashboard` input, send the receipt (src/receipt.js): the post step,
// or `clampd/action/finalize` as a step of its own (doc 16 §12). Runs even
// when the job failed. Signing is a separate job (README), so the evidence
// is signed where the agent never ran.
import * as core from "@actions/core";
import { DefaultArtifactClient } from "@actions/artifact";
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { sendReceipt } from "./receipt.js";
import {
  MARKER, SYSTEM_BIN, artifactName, artifactNameWarning, childEnv, command, commentBody, commentTarget, parseSummary,
  sha256, shouldComment, splitFinalize,
} from "./lib.js";

// The root-owned run marker, if this job has one.
export function marked() {
  try {
    return JSON.parse(readFileSync(MARKER, "utf8"));
  } catch {
    return null;
  }
}

export async function finish(bin, system, inputs) {
  const env = childEnv(process.env, inputs);
  let r;
  if (marked()?.network) {
    // Network mode: sudo allows only this exact line (doc 16 §10.1), and
    // finalize takes the job's values from the marker and writes the
    // summary and outputs to its standard output.
    r = spawnSync("sudo", ["-n", SYSTEM_BIN, "ci", "finalize"], {
      env: { PATH: process.env.PATH || "/usr/bin:/bin" }, encoding: "utf8",
      stdio: ["ignore", "pipe", "inherit"], maxBuffer: 64 << 20,
    });
    const { summary, outputs } = splitFinalize(r.stdout || "");
    process.stdout.write(summary);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
    for (const [k, v] of outputs) core.setOutput(k, v);
  } else {
    const c = command(bin, ["ci", "finalize"], env, system);
    r = spawnSync(c.file, c.args, { env: c.env, stdio: "inherit" });
  }
  const failed = r.error ? r.error.message : r.status !== 0 ? `exit ${r.status}` : null;

  await comment(inputs, marked());

  // Upload whatever finalize wrote, even when it failed the run.
  const dir = path.join(process.env.RUNNER_TEMP || "/tmp", "clampd-evidence");
  if (existsSync(dir)) {
    const files = readdirSync(dir).map((f) => path.join(dir, f));
    const name = artifactName(inputs.artifact, process.env);
    const nameWarning = artifactNameWarning(inputs.artifact);
    if (nameWarning) core.warning(nameWarning);
    const client = new DefaultArtifactClient();
    const digest = sha256(readFileSync(path.join(dir, "manifest.json")));
    try {
      const up = await client.uploadArtifact(name, files, dir, { retentionDays: 90 });
      core.info(`Evidence uploaded as artifact ${name} (${up.id})`);
      await sendReceipt(inputs.dashboard, digest, process.env, {
        getIDToken: core.getIDToken, setSecret: core.setSecret, fetch, info: core.info, warning: core.warning,
      });
      await core.summary
        .addRaw(`\nEvidence: artifact \`${name}\`, manifest sha256 \`${digest}\`. ` +
          "Check the record with `clampd audit verify`.\n")
        .write();
    } catch (e) {
      core.warning(`Evidence upload failed: ${e.message}`);
    }
  } else {
    core.warning("clampd ci finalize wrote no evidence folder");
  }
  if (failed) core.setFailed(`clampd ci finalize: ${failed}; see the job summary`);
}

// Clampd's decisions on the issue or pull request (v0.1.1). A failure to
// comment is a warning, never a failed job.
async function comment(inputs, run) {
  const mode = inputs.comment || "on-stop";
  const file = process.env.GITHUB_STEP_SUMMARY;
  if (mode === "never" || !file || !existsSync(file)) return;
  const parsed = parseSummary(readFileSync(file, "utf8"));
  if (!shouldComment(mode, parsed)) return;
  let payload = {};
  try {
    payload = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  } catch {
    // no event payload: only comment-on can name a target
  }
  const n = commentTarget(payload, inputs.commentOn);
  if (!n) return;
  const repo = process.env.GITHUB_REPOSITORY;
  const server = process.env.GITHUB_SERVER_URL || "https://github.com";
  const api = process.env.GITHUB_API_URL || "https://api.github.com";
  const runUrl = `${server}/${repo}/actions/runs/${process.env.GITHUB_RUN_ID}`;
  try {
    const res = await fetch(`${api}/repos/${repo}/issues/${n}/comments`, {
      method: "POST",
      headers: {
        // Network mode: the placeholder, which the proxy swaps (doc 16 §12.2).
        authorization: `Bearer ${run?.network && run.placeholder ? run.placeholder : core.getInput("token")}`,
        accept: "application/vnd.github+json",
        "content-type": "application/json",
      },
      body: JSON.stringify({ body: commentBody(parsed, runUrl) }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    core.info(`Clampd's decisions commented on #${n}`);
  } catch (e) {
    core.warning(`Could not comment on #${n}: ${e.message} (the job needs issues: write or pull-requests: write)`);
  }
}
