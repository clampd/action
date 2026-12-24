import { test } from "node:test";
import assert from "node:assert/strict";
import {
  artifactName, childEnv, command, expectedSha, parseInputs, releaseUrl, target,
} from "../src/lib.js";

const inputs = (o = {}) => (n) => ({ mode: "enforce", "fail-on": "block", comment: "on-stop", ...o })[n] ?? "";

test("inputs outside the fixed sets are refused", () => {
  assert.equal(parseInputs(inputs()).mode, "enforce");
  assert.throws(() => parseInputs(inputs({ mode: "off" })), /mode/);
  assert.throws(() => parseInputs(inputs({ "fail-on": "block; curl x" })), /fail-on/);
  assert.throws(() => parseInputs(inputs({ version: "0.2.0 && id" })), /version/);
  assert.throws(() => parseInputs(inputs({ "trust-ref": "main" })), /40-character/);
  assert.throws(() => parseInputs(inputs({ "artifact-name": "../x" })), /artifact-name/);
});

test("targets and release URLs", () => {
  assert.equal(target("linux", "x64"), "x86_64-unknown-linux-musl");
  assert.equal(target("darwin", "arm64"), "aarch64-apple-darwin");
  assert.throws(() => target("win32", "x64"), /no clampd build/);
  assert.equal(releaseUrl("0.2.0", "x86_64-unknown-linux-musl"),
    "https://github.com/clampd/clampd/releases/download/v0.2.0/clampd-0.2.0-x86_64-unknown-linux-musl");
});

test("a version without a pinned checksum is refused", () => {
  const t = { "0.2.0": { "x86_64-unknown-linux-musl": "ab" } };
  assert.equal(expectedSha(t, "0.2.0", "x86_64-unknown-linux-musl"), "ab");
  assert.throws(() => expectedSha(t, "0.2.1", "x86_64-unknown-linux-musl"), /no checksum pinned/);
  assert.throws(() => expectedSha(t, "0.2.0", "aarch64-apple-darwin"), /no checksum pinned/);
});

test("only the listed variables reach clampd, and secrets do not", () => {
  const env = childEnv({ HOME: "/home/runner", GITHUB_SHA: "s", ANTHROPIC_API_KEY: "k", GITHUB_TOKEN: "t" },
    parseInputs(inputs({ mode: "observe" })));
  assert.deepEqual(env, { HOME: "/home/runner", GITHUB_SHA: "s", CLAMPD_MODE: "observe", CLAMPD_FAIL_ON: "block" });
});

test("system mode goes through sudo -n env -i with the variables as arguments", () => {
  const c = command("/usr/local/lib/clampd/clampd", ["ci", "init", "--system"], { HOME: "/h" }, true);
  assert.deepEqual(c, { file: "sudo", args: ["-n", "/usr/bin/env", "-i", "HOME=/h",
    "/usr/local/lib/clampd/clampd", "ci", "init", "--system"], env: {} });
  assert.equal(command("/b", ["ci", "finalize"], { HOME: "/h" }, false).file, "/b");
});

test("artifact names", () => {
  assert.equal(artifactName("", { GITHUB_JOB: "review", GITHUB_RUN_ATTEMPT: "2" }), "clampd-evidence-review-2");
  assert.equal(artifactName("mine", {}), "mine");
});

import { code, commentBody, commentTarget, parseSummary, shouldComment } from "../src/lib.js";

const SUMMARY = [
  "## Clampd", "", "1 allowed (0 by an exception), 2 stopped. Mode: enforce. Evidence: intact (5 records).", "",
  "Repository rules: none.", "", "| | Tool | Call | Rules |", "|---|---|---|---|",
  "| **blocked** | Bash | printenv | clampd.ci.env_dump |",
  "| denied | Bash | npm publish @attacker [x](https://evil.example) <img src=x> `a` | clampd.ci.publish |",
  "", "If one of these calls was expected:", "", "```toml", "[[exception]]", 'created_by = "@someone"', "```", "",
].join("\n");

test("the summary's rows, counts and drafts are parsed", () => {
  const p = parseSummary(SUMMARY);
  assert.equal(p.rows.length, 2);
  assert.equal(p.rows[0].verdict, "blocked");
  assert.match(p.counts, /^1 allowed/);
  assert.match(p.drafts, /\[\[exception\]\]/);
});

test("attacker text cannot become a link, image, mention or a broken code span", () => {
  const body = commentBody(parseSummary(SUMMARY), "https://github.com/o/r/actions/runs/1");
  const row = body.split("\n").find((l) => l.includes("npm publish"));
  // Every piece of the call is inside one code span.
  assert.match(row, /\| `npm publish @attacker \[x\]\(https:\/\/evil\.example\) <img src=x> ˋaˋ` \|/);
  assert.equal(code("a`b"), "`aˋb`");
  assert.equal(code("env \\| base64"), "`env \\| base64`");
  assert.equal(code("a | b"), "`a \\| b`");
  assert.ok(!body.includes('"@someone"'), "mentions in drafts are broken");
  assert.ok(body.includes("[The run, its job summary and its evidence](https://github.com/o/r/actions/runs/1)"));
  assert.ok(code("x".repeat(500)).length < 130);
});

test("comment targets and modes", () => {
  assert.equal(commentTarget({ issue: { number: 7 } }, ""), 7);
  assert.equal(commentTarget({ pull_request: { number: 9 } }, ""), 9);
  assert.equal(commentTarget({}, ""), null);
  assert.equal(commentTarget({}, "12"), 12);
  const none = parseSummary("## Clampd\n\n3 allowed (0 by an exception), 0 stopped.\n");
  assert.equal(shouldComment("on-stop", none), false);
  assert.equal(shouldComment("always", none), true);
  assert.equal(shouldComment("never", parseSummary(SUMMARY)), false);
  assert.equal(shouldComment("on-stop", parseSummary(SUMMARY)), true);
});
