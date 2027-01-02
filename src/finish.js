// `clampd ci finalize`, which also sends the dashboard's receipt itself
// (doc 16 N5), then upload the evidence (doc 11 §9): the post step, or
// `clampd/action/finalize` as a step of its own (doc 16 §12), and the post
// step again after it. Runs even when the job failed. In network mode the
// upload is recorded (the manifest's sha256), and a later run that finds the
// same manifest uploaded does nothing more: `ci finalize` keeps the bundle it
// built first, so an upload that failed is tried again with it. Signing is a
// separate job (README), so the evidence is signed where the agent never ran.
import * as core from "@actions/core";
import { DefaultArtifactClient } from "@actions/artifact";
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { readRegular } from "./files.js";
import {
  MARKER, SUDO, SUDO_ENV, SYSTEM_BIN, artifactName, artifactNameWarning, command, commentBody, commentTarget,
  finalizeEnv, parseSummary, sha256, shouldComment, splitFinalize, uploadedFile, wasUploaded,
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
  // Read once, before finalize marks the run finalized.
  const run = marked();
  let r;
  let summary = null;
  let untrusted = null;
  if (run?.network) {
    // Network mode: sudo allows only this exact line (doc 16 §10.1), and
    // finalize takes the job's values from the marker and writes the
    // summary and outputs to its standard output.
    r = spawnSync(SUDO, ["-n", SYSTEM_BIN, "ci", "finalize"], {
      env: SUDO_ENV, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], maxBuffer: 64 << 20,
    });
    const split = splitFinalize(r.stdout || "");
    summary = split.summary;
    for (const [k, v] of split.outputs) core.setOutput(k, v);
    untrusted = split.outputs.find(([k]) => k === "evidence")?.[1] ?? null;
  } else {
    const c = command(bin, ["ci", "finalize"], finalizeEnv(process.env, inputs, system), system);
    r = spawnSync(c.file, c.args, { env: c.env, stdio: "inherit" });
  }
  const failed = r.error ? r.error.message : r.status !== 0 ? `exit ${r.status}` : null;
  const done = () => {
    if (failed) core.setFailed(`clampd ci finalize: ${failed}; see the job summary`);
  };

  const dir = path.join(process.env.RUNNER_TEMP || "/tmp", "clampd-evidence");
  const manifest = path.join(dir, "manifest.json");
  // The job user's folder: a small regular file only.
  const bytes = readRegular(manifest, 1 << 20);
  const digest = bytes ? sha256(bytes) : "";
  const record = uploadedFile(process.env);
  // The record is the job user's file: only a small regular one counts.
  if (run?.network && wasUploaded(readRegular(record, 256)?.toString(), digest)) {
    core.info(`The evidence (manifest sha256 ${digest}) was finalized and uploaded earlier in this job`);
    return done();
  }
  if (summary !== null) {
    process.stdout.write(summary);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
  }
  await comment(inputs, run);

  // Upload whatever finalize wrote, even when it failed the run; not a
  // folder finalize found changed since it built it.
  if (untrusted) {
    core.warning(`Evidence not uploaded: ${untrusted}`);
  } else if (digest) {
    const files = readdirSync(dir).map((f) => path.join(dir, f));
    const name = artifactName(inputs.artifact, process.env);
    const nameWarning = artifactNameWarning(inputs.artifact);
    if (nameWarning) core.warning(nameWarning);
    const client = new DefaultArtifactClient();
    try {
      const up = await client.uploadArtifact(name, files, dir, { retentionDays: 90 });
      if (run?.network) writeFileSync(record, digest);
      core.info(`Evidence uploaded as artifact ${name} (${up.id})`);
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
  done();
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
