import { test } from "node:test";
import assert from "node:assert/strict";
import {
  artifactName, childEnv, command, expectedSha, parseInputs, releaseUrl, target,
} from "../src/lib.js";

const inputs = (o = {}) => (n) => ({ mode: "enforce", "fail-on": "block", ...o })[n] ?? "";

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
