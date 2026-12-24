// Post step: `clampd ci finalize`, then upload the evidence (doc 11 §9).
// Runs even when the job failed. Signing is a separate job (README), so the
// evidence is signed where the agent never ran.
import * as core from "@actions/core";
import { DefaultArtifactClient } from "@actions/artifact";
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { artifactName, childEnv, command, sha256 } from "./lib.js";

async function post() {
  const bin = core.getState("bin");
  if (!bin) {
    core.info("Clampd was not set up in this job; nothing to finalize");
    return;
  }
  const system = core.getState("system") === "true";
  const inputs = JSON.parse(core.getState("inputs"));
  const env = childEnv(process.env, inputs);
  const c = command(bin, ["ci", "finalize"], env, system);
  const r = spawnSync(c.file, c.args, { env: c.env, stdio: "inherit" });
  const failed = r.error ? r.error.message : r.status !== 0 ? `exit ${r.status}` : null;

  // Upload whatever finalize wrote, even when it failed the run.
  const dir = path.join(process.env.RUNNER_TEMP || "/tmp", "clampd-evidence");
  if (existsSync(dir)) {
    const files = readdirSync(dir).map((f) => path.join(dir, f));
    const name = artifactName(inputs.artifact, process.env);
    const client = new DefaultArtifactClient();
    const digest = sha256(readFileSync(path.join(dir, "manifest.json")));
    try {
      const up = await client.uploadArtifact(name, files, dir, { retentionDays: 90 });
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
  if (failed) core.setFailed(`clampd ci finalize: ${failed}; see the job summary`);
}

post().catch((e) => core.setFailed(e.message));
