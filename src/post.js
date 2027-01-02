// Post step: `clampd ci finalize` and the evidence upload (src/finish.js).
// After `clampd/action/finalize` ran them as a step of its own, finish finds
// that step's upload recorded and does nothing more; if that upload failed,
// it tries again with the same bundle (doc 16 N5).
import * as core from "@actions/core";
import { finish } from "./finish.js";

async function post() {
  const bin = core.getState("bin");
  if (!bin) {
    core.info("Clampd was not set up in this job; nothing to finalize");
    return;
  }
  await finish(bin, core.getState("system") === "true", JSON.parse(core.getState("inputs")));
}

post().catch((e) => core.setFailed(e.message));
