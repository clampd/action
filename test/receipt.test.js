import { test } from "node:test";
import assert from "node:assert/strict";
import { dashboardUrl, finalizedDashboardWarning, receiptBody, sendReceipt } from "../src/receipt.js";
import { parseFinalizeInputs, parseInputs } from "../src/lib.js";

const ENV = {
  GITHUB_REPOSITORY: "acme/api", GITHUB_RUN_ID: "52311471943", GITHUB_RUN_ATTEMPT: "1", GITHUB_JOB: "review",
  ACTIONS_ID_TOKEN_REQUEST_URL: "https://token.example/id",
};
const DIGEST = "ab".repeat(32);
const TOKEN = "eyJ.oidc.token";

// Fakes that record every call; `fetchError` and `tokenError` are thrown.
function fakes({ res = { ok: true, status: 201, statusText: "Created" }, fetchError, tokenError } = {}) {
  const calls = { getIDToken: [], setSecret: [], fetch: [], info: [], warning: [] };
  return {
    calls,
    deps: {
      getIDToken: async (aud) => {
        calls.getIDToken.push(aud);
        if (tokenError) throw tokenError;
        return TOKEN;
      },
      setSecret: (s) => calls.setSecret.push(s),
      fetch: async (url, init) => {
        calls.fetch.push({ url, init });
        if (fetchError) throw fetchError;
        return { ...res, text: async () => `body with ${TOKEN}` };
      },
      info: (m) => calls.info.push(m),
      warning: (m) => calls.warning.push(m),
    },
  };
}

const logged = (calls) => [...calls.info, ...calls.warning].join("\n");

test("the dashboard input: https only, no credentials, query or fragment", () => {
  assert.deepEqual(dashboardUrl(""), {});
  assert.deepEqual(dashboardUrl("  "), {});
  assert.deepEqual(dashboardUrl(undefined), {});
  assert.deepEqual(dashboardUrl("https://api.clampd.dev"), { url: "https://api.clampd.dev" });
  assert.deepEqual(dashboardUrl(" https://api.clampd.dev/ "), { url: "https://api.clampd.dev" });
  assert.deepEqual(dashboardUrl("https://clampd.acme.internal/api//"), { url: "https://clampd.acme.internal/api" });
  assert.deepEqual(dashboardUrl("http://localhost:8787"), { url: "http://localhost:8787" });
  assert.deepEqual(dashboardUrl("http://127.0.0.1:8787/"), { url: "http://127.0.0.1:8787" });
  for (const same of ["https://API.clampd.dev/", "https://api.clampd.dev:443", "HTTPS://api.CLAMPD.dev:443/"]) {
    assert.deepEqual(dashboardUrl(same), { url: "https://api.clampd.dev" }, same);
  }
  assert.deepEqual(dashboardUrl("https://api.clampd.dev:8443/"), { url: "https://api.clampd.dev:8443" });
  for (const [given, why] of [
    ["api.clampd.dev", /not a URL/],
    ["http://api.clampd.dev", /https/],
    ["http://localhost.evil.dev", /https/],
    ["ftp://api.clampd.dev", /https/],
    ["https://user:pw@api.clampd.dev", /credentials/],
    ["https://user@api.clampd.dev", /credentials/],
    ["https://api.clampd.dev/?x=1", /query/],
    ["https://api.clampd.dev/?", /query/],
    ["https://api.clampd.dev/#f", /fragment/],
  ]) {
    const r = dashboardUrl(given);
    assert.equal(r.url, undefined, given);
    assert.match(r.warning, why, given);
    assert.match(r.warning, /^input dashboard: .*; no receipt is sent$/);
  }
});

test("the receipt body names the run, the job and the manifest digest", () => {
  assert.deepEqual(receiptBody(ENV, DIGEST), {
    v: 1, run: "acme/api#52311471943.1", job: "review", manifest: `sha256:${DIGEST}`,
  });
});

test("without the dashboard input nothing is requested or sent, even with id-token: write", async () => {
  for (const given of ["", "   ", undefined]) {
    const { calls, deps } = fakes();
    await sendReceipt(given, DIGEST, ENV, deps);
    assert.deepEqual(calls, { getIDToken: [], setSecret: [], fetch: [], info: [], warning: [] });
  }
});

test("a bad dashboard URL is one warning and nothing is requested", async () => {
  const { calls, deps } = fakes();
  await sendReceipt("http://api.clampd.dev", DIGEST, ENV, deps);
  assert.equal(calls.warning.length, 1);
  assert.equal(calls.getIDToken.length + calls.fetch.length + calls.info.length, 0);
});

test("without id-token: write, one warning and no token is asked for", async () => {
  const { calls, deps } = fakes();
  const { ACTIONS_ID_TOKEN_REQUEST_URL: _, ...env } = ENV;
  await sendReceipt("https://api.clampd.dev", DIGEST, env, deps);
  assert.deepEqual(calls.warning, ["Receipt not sent: the job needs permissions: id-token: write to send a receipt"]);
  assert.equal(calls.getIDToken.length + calls.fetch.length, 0);
});

test("the audience and the POST base are the same normalised URL", async () => {
  const { calls, deps } = fakes();
  await sendReceipt("https://API.clampd.dev:443/", DIGEST, ENV, deps);
  assert.deepEqual(calls.getIDToken, ["https://api.clampd.dev"]);
  assert.equal(calls.fetch[0].url, "https://api.clampd.dev/v1/ci/receipts");
});

test("one deadline covers the token request: a token that never comes is one warning", async () => {
  const { calls, deps } = fakes();
  deps.getIDToken = () => new Promise(() => {});
  await sendReceipt("https://api.clampd.dev", DIGEST, ENV, { ...deps, timeoutMs: 20 });
  assert.deepEqual(calls.warning, ["Receipt to api.clampd.dev not sent: no answer in 0.02 s"]);
  assert.equal(calls.fetch.length + calls.setSecret.length, 0);
});

test("the fetch gets the same deadline's signal, which aborts when the time is up", async () => {
  const { calls, deps } = fakes();
  deps.fetch = (url, init) => new Promise((_, reject) => {
    calls.fetch.push({ url, init });
    init.signal.addEventListener("abort", () => reject(init.signal.reason));
  });
  await sendReceipt("https://api.clampd.dev", DIGEST, ENV, { ...deps, timeoutMs: 20 });
  assert.equal(calls.fetch.length, 1);
  assert.deepEqual(calls.warning, ["Receipt to api.clampd.dev not sent: no answer in 0.02 s"]);
});

test("a dashboard on clampd/action is warned about once finalize ran in its own step", () => {
  assert.equal(finalizedDashboardWarning({ dashboard: "" }), null);
  assert.equal(finalizedDashboardWarning({}), null);
  assert.equal(finalizedDashboardWarning(null), null);
  assert.match(finalizedDashboardWarning({ dashboard: "https://api.clampd.dev" }),
    /set dashboard on clampd\/action\/finalize in network mode/);
});

test("the receipt is posted with the OIDC token for the dashboard's audience", async () => {
  const { calls, deps } = fakes();
  await sendReceipt("https://api.clampd.dev/", DIGEST, ENV, deps);
  assert.deepEqual(calls.getIDToken, ["https://api.clampd.dev"]);
  assert.deepEqual(calls.setSecret, [TOKEN]);
  assert.equal(calls.fetch.length, 1);
  const { url, init } = calls.fetch[0];
  assert.equal(url, "https://api.clampd.dev/v1/ci/receipts");
  assert.equal(init.method, "POST");
  assert.deepEqual(init.headers, { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" });
  assert.deepEqual(JSON.parse(init.body), receiptBody(ENV, DIGEST));
  assert.equal(init.redirect, "error");
  assert.ok(init.signal instanceof AbortSignal);
  assert.deepEqual(calls.info, ["Receipt sent to api.clampd.dev"]);
  assert.deepEqual(calls.warning, []);
});

test("a refused receipt is one warning with the status only", async () => {
  const { calls, deps } = fakes({ res: { ok: false, status: 404, statusText: "Not Found" } });
  await sendReceipt("https://api.clampd.dev", DIGEST, ENV, deps);
  assert.deepEqual(calls.warning, ["Receipt to api.clampd.dev not sent: HTTP 404 Not Found"]);
  assert.deepEqual(calls.info, []);
  assert.ok(!logged(calls).includes(TOKEN));
});

test("network errors, timeouts and token errors are one warning and never throw", async () => {
  const timeout = Object.assign(new Error("The operation was aborted due to timeout"), { name: "TimeoutError" });
  for (const [opts, want] of [
    [{ fetchError: new TypeError("fetch failed") }, "Receipt to api.clampd.dev not sent: fetch failed"],
    [{ fetchError: timeout }, "Receipt to api.clampd.dev not sent: no answer in 10 s"],
    [{ tokenError: new Error("Failed to get ID Token.\n Error Message: nope") }, "Receipt to api.clampd.dev not sent: Failed to get ID Token."],
  ]) {
    const { calls, deps } = fakes(opts);
    await sendReceipt("https://api.clampd.dev", DIGEST, ENV, deps);
    assert.deepEqual(calls.warning, [want]);
    assert.ok(!logged(calls).includes(TOKEN));
    assert.equal(calls.fetch.length, opts.tokenError ? 0 : 1);
  }
});

test("the dashboard input reaches finish() from the main step and from the finalize step", () => {
  const base = { mode: "enforce", "fail-on": "block", comment: "on-stop", network: "off", egress: "record" };
  assert.equal(parseInputs((n) => ({ ...base, dashboard: " https://api.clampd.dev " })[n] ?? "").dashboard,
    "https://api.clampd.dev");
  assert.equal(parseInputs((n) => base[n] ?? "").dashboard, "");
  assert.equal(parseFinalizeInputs((n) => ({ comment: "never", dashboard: "https://api.clampd.dev" })[n] ?? "", {}).dashboard,
    "https://api.clampd.dev");
});
