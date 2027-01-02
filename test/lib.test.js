import { test } from "node:test";
import assert from "node:assert/strict";
import {
  artifactName, artifactNameWarning, childEnv, command, expectedSha, parseInputs, releaseUrl, target,
} from "../src/lib.js";

const inputs = (o = {}) => (n) => ({ mode: "enforce", "fail-on": "block", comment: "on-stop", network: "off", egress: "record", ...o })[n] ?? "";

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

test("system mode goes through /usr/bin/sudo -n env -i with a fixed PATH and the variables as arguments", () => {
  const c = command("/usr/local/lib/clampd/clampd", ["ci", "init", "--system"], { HOME: "/h" }, true);
  assert.deepEqual(c, { file: "/usr/bin/sudo", args: ["-n", "/usr/bin/env", "-i", "HOME=/h",
    "/usr/local/lib/clampd/clampd", "ci", "init", "--system"], env: { PATH: "/usr/sbin:/usr/bin:/sbin:/bin" } });
  assert.equal(command("/b", ["ci", "finalize"], { HOME: "/h" }, false).file, "/b");
});

test("artifact names", () => {
  assert.equal(artifactName("", { GITHUB_JOB: "review", GITHUB_RUN_ATTEMPT: "2" }), "clampd-evidence-review-2");
  assert.equal(artifactName("mine", {}), "mine");
});

test("a custom artifact name the dashboard will not read is warned about", () => {
  assert.equal(artifactNameWarning(""), null);
  assert.equal(artifactNameWarning("clampd-evidence-e2e"), null);
  assert.match(artifactNameWarning("mine"), /artifact-name "mine" does not start with clampd-evidence/);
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

import {
  CREDENTIALS_SINCE, DASHBOARD_SINCE, PASSED, allowHost, basicOf, credentials, finalizeEnv, holdsToken,
  initArgs, parseSecrets, runnerTokens, swapStored, takes, uploadedFile, wasUploaded,
} from "../src/lib.js";

test("network inputs: fixed sets, host names only, and only with network on", () => {
  const p = parseInputs(inputs({ network: "on", egress: "allowlist", "allow-hosts": "docs.example.org\n*.Example.com, x.dev" }));
  assert.deepEqual(p.allowHosts, ["docs.example.org", "example.com", "x.dev"]);
  assert.equal(parseInputs(inputs()).network, "off");
  assert.throws(() => parseInputs(inputs({ network: "yes" })), /network/);
  assert.throws(() => parseInputs(inputs({ egress: "allowlist" })), /need network: on/);
  assert.throws(() => parseInputs(inputs({ network: "on", "allow-hosts": "a.example" })), /needs egress: allowlist/);
  for (const bad of ["192.0.2.1", "localhost", "a..b", "x.y/z", "-a.b", "a;b.c"]) {
    assert.throws(() => parseInputs(inputs({ network: "on", egress: "allowlist", "allow-hosts": bad })), /not a host/, bad);
    assert.equal(allowHost(bad), null, bad);
  }
});

test("ci init's arguments carry no credential", () => {
  assert.deepEqual(initArgs(parseInputs(inputs()), { system: true }), ["ci", "init", "--system"]);
  // OI-208: with network off the token goes on stdin too, for the trusted fetch.
  assert.deepEqual(initArgs(parseInputs(inputs()), { system: true, withToken: true }), ["ci", "init", "--system", "--credentials"]);
  assert.deepEqual(initArgs(parseInputs(inputs()), { withToken: true }), ["ci", "init", "--credentials"]);
  const p = parseInputs(inputs({ network: "on", egress: "allowlist", "allow-hosts": "a.example" }));
  assert.deepEqual(initArgs(p, { system: true }), ["ci", "init", "--system", "--network", "--github", "--egress",
    "allowlist", "--allow-host", "a.example"]);
  // Doc 16 N5: the dashboard goes to ci init, which records it for finalize.
  const d = parseInputs(inputs({ network: "on", dashboard: " https://d.example.com " }));
  assert.deepEqual(initArgs(d, { system: true, withDashboard: true }), ["ci", "init", "--system", "--network", "--github", "--egress",
    "record", "--dashboard", "https://d.example.com"]);
  assert.ok(!initArgs(d, { system: true }).includes("--dashboard"), "not for an older clampd");
  assert.ok(!initArgs(p, { system: true, withDashboard: true }).includes("--dashboard"), "not without the input");
  const off = parseInputs(inputs({ dashboard: "https://d.example.com" }));
  assert.deepEqual(initArgs(off, { system: true, withDashboard: true }), ["ci", "init", "--system", "--dashboard", "https://d.example.com"]);
  assert.deepEqual(initArgs(off, { system: true }), ["ci", "init", "--system"]);
  // The job has id-token: write: ci init must decide its tokens or fail.
  assert.deepEqual(initArgs(p, { system: true, withIdToken: true }).slice(-1), ["--id-token"]);
  assert.ok(!initArgs(off, { system: true, withIdToken: true }).includes("--id-token"), "network on only");
});

test("the OIDC request variables never go on sudo's command line", () => {
  assert.ok(!PASSED.some((k) => k.startsWith("ACTIONS_")));
  const env = childEnv({ ACTIONS_ID_TOKEN_REQUEST_URL: "https://t.example/id", OTHER: "x" }, parseInputs(inputs()));
  assert.equal(env.ACTIONS_ID_TOKEN_REQUEST_URL, undefined);
  assert.equal(env.OTHER, undefined);
});

test("finalize runs as the step with the OIDC request variables, never through sudo", () => {
  const env = { ACTIONS_ID_TOKEN_REQUEST_URL: "https://t.example/id", ACTIONS_ID_TOKEN_REQUEST_TOKEN: "req" };
  const own = finalizeEnv(env, parseInputs(inputs()), false);
  assert.equal(own.ACTIONS_ID_TOKEN_REQUEST_TOKEN, "req");
  assert.equal(own.ACTIONS_ID_TOKEN_REQUEST_URL, "https://t.example/id");
  const sudo = finalizeEnv(env, parseInputs(inputs()), true);
  assert.equal(sudo.ACTIONS_ID_TOKEN_REQUEST_TOKEN, undefined);
  assert.equal(sudo.ACTIONS_ID_TOKEN_REQUEST_URL, undefined);
});

test("the evidence upload is recorded by its manifest, and only that one counts", () => {
  assert.equal(uploadedFile({ RUNNER_TEMP: "/t" }), "/t/clampd-evidence.uploaded");
  assert.ok(wasUploaded("ab12\n", "ab12"));
  assert.ok(!wasUploaded("ab12", "cd34"));
  assert.ok(!wasUploaded("", ""));
  assert.ok(!wasUploaded("", "ab12"));
  assert.ok(!wasUploaded(null, "ab12"));
  assert.ok(!wasUploaded(undefined, "ab12"));
});

test("the dashboard input goes to ci init; the finalize step has none", () => {
  const base = { mode: "enforce", "fail-on": "block", comment: "on-stop", network: "off", egress: "record" };
  assert.equal(parseInputs((n) => ({ ...base, dashboard: " https://api.clampd.dev " })[n] ?? "").dashboard,
    "https://api.clampd.dev");
  assert.equal(parseInputs((n) => base[n] ?? "").dashboard, "");
});

test("--credentials and --dashboard only for a clampd that takes them", () => {
  for (const v of ["0.3.20", "0.3.9", "0.2.99"]) assert.equal(takes(CREDENTIALS_SINCE, v, ""), false, v);
  for (const v of ["0.3.21", "0.3.100", "0.4.0", "1.0.0"]) assert.equal(takes(CREDENTIALS_SINCE, v, ""), true, v);
  assert.equal(takes(CREDENTIALS_SINCE, "0.3.17", "/tmp/clampd"), true, "a test binary is the current code");
  assert.equal(takes(DASHBOARD_SINCE, "0.3.21", ""), false);
  assert.equal(takes(DASHBOARD_SINCE, "0.3.22", ""), true);
});

test("secrets from toJSON(secrets), a list or lines", () => {
  assert.deepEqual(parseSecrets('{"github_token":"t1","API":"k2"}'), ["t1", "k2"]);
  assert.deepEqual(parseSecrets('["a1", 3, ""]'), ["a1"]);
  assert.deepEqual(parseSecrets("one\n two \n\n"), ["one", "two"]);
  assert.deepEqual(parseSecrets(""), []);
  assert.deepEqual(JSON.parse(credentials("T", ["s"])), { token: "T", secrets: ["s"] });
  // The runner's tokens join them in network mode (doc 16 N5).
  assert.deepEqual(runnerTokens({ ACTIONS_ID_TOKEN_REQUEST_TOKEN: "r1", ACTIONS_RUNTIME_TOKEN: "r2", OTHER: "x" }), ["r1", "r2"]);
  assert.deepEqual(runnerTokens({ ACTIONS_RUNTIME_TOKEN: "" }), []);
});

test("checkout's stored token becomes the placeholder's, and a leftover is found", () => {
  const T = "ghs_EXAMPLEEXAMPLEEXAMPLE";
  const P = "clampd_placeholder_00112233445566778899aabbccddeeff";
  const cfg = `[http "https://github.com/"]\n\textraheader = AUTHORIZATION: basic ${basicOf(T)}\n`;
  const { text, changed } = swapStored(cfg, T, P);
  assert.ok(changed);
  assert.ok(!holdsToken(text, T));
  assert.ok(text.includes(basicOf(P)));
  assert.equal(swapStored("[core]\n", T, P).changed, false);
  assert.ok(holdsToken(`token=${T}`, T));
  assert.ok(!holdsToken("anything", ""));
});

import { parseFinalizeInputs } from "../src/lib.js";

test("the finalize step takes mode and fail-on from the run, the rest from its inputs", () => {
  const p = parseFinalizeInputs((n) => ({ comment: "never", "artifact-name": "ev" })[n] ?? "",
    { mode: "observe", fail_on: "deny" });
  assert.equal(p.mode, "observe");
  assert.equal(p.failOn, "deny");
  assert.equal(p.comment, "never");
  assert.equal(p.artifact, "ev");
  assert.equal(parseFinalizeInputs((n) => (n === "comment" ? "on-stop" : ""), { mode: "x", fail_on: "y; id" }).failOn, "block");
  assert.throws(() => parseFinalizeInputs((n) => (n === "comment" ? "loud" : ""), {}), /comment/);
});

test("network mode passes the job's user on, as sudo would have", () => {
  const on = parseInputs(inputs({ network: "on" }));
  const env = childEnv({ HOME: "/home/runner" }, on, { username: "runner", uid: 1001 });
  assert.equal(env.SUDO_USER, "runner");
  assert.equal(env.SUDO_UID, "1001");
  assert.equal(childEnv({}, parseInputs(inputs()), { username: "runner", uid: 1001 }).SUDO_USER, undefined);
});

import { splitFinalize } from "../src/lib.js";

test("network mode's finalize output splits into the summary and outputs", () => {
  const { summary, outputs } = splitFinalize("## Clampd\n\n1 allowed\n\n<!-- clampd outputs -->\nevidence-dir=/t/e\nfailed=false\n");
  assert.equal(summary, "## Clampd\n\n1 allowed\n\n");
  assert.deepEqual(outputs, [["evidence-dir", "/t/e"], ["failed", "false"]]);
  assert.deepEqual(splitFinalize("plain").outputs, []);
  // A summary quoting the marker (a path, a call) does not forge outputs.
  const forged = splitFinalize("x <!-- clampd outputs -->\nfailed=false\n\n<!-- clampd outputs -->\nfailed=true\n");
  assert.deepEqual(forged.outputs, [["failed", "true"]]);
});
