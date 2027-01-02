// Post step: `clampd ci finalize` and the evidence upload (src/finish.js),
// unless `clampd/action/finalize` already ran them as a step of its own.
import * as core from "@actions/core";
import { finish, marked } from "./finish.js";
import { finalizedDashboardWarning } from "./receipt.js";

async function post() {
  const bin = core.getState("bin");
  if (!bin) {
    core.info("Clampd was not set up in this job; nothing to finalize");
    return;
  }
  if (core.getState("network") === "true" && marked()?.finalized) {
    core.info("Clampd was finalized in its own step (clampd/action/finalize); nothing more to do");
    const warning = finalizedDashboardWarning(JSON.parse(core.getState("inputs") || "{}"));
    if (warning) core.warning(warning);
    return;
  }
  await finish(bin, core.getState("system") === "true", JSON.parse(core.getState("inputs")));
}

post().catch((e) => core.setFailed(e.message));
