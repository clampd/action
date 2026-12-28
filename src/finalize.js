// `clampd/action/finalize`: `clampd ci finalize` and the evidence upload as a
// step of their own, right after the agent (doc 16 §12, network mode). It
// ends what the agent left behind and switches egress to record, so later
// steps can upload artifacts; the main action's post step then does nothing.
import * as core from "@actions/core";
import { finish, marked } from "./finish.js";
import { SYSTEM_BIN, parseFinalizeInputs } from "./lib.js";

async function main() {
  const run = marked();
  if (!run?.network) {
    throw new Error("clampd/action/finalize needs clampd/action with network: on earlier in this job");
  }
  if (run.finalized) {
    core.info("Clampd was already finalized in this job");
    return;
  }
  const inputs = parseFinalizeInputs((n) => core.getInput(n), run);
  await finish(SYSTEM_BIN, true, inputs);
}

main().catch((e) => core.setFailed(e.message));
