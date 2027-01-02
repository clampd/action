// The CI receipt (clampd-design doc 29 §3.3, §6.4): only when the job sets
// the `dashboard` input, after the evidence is uploaded, the job's OIDC token
// vouches to the dashboard for the run and the manifest's digest. Without the
// input nothing is requested or sent. Tested in test/receipt.test.js.

export const RECEIPT_PATH = "/v1/ci/receipts";
export const RECEIPT_TIMEOUT_MS = 10_000;
const LOCAL = ["localhost", "127.0.0.1"];

// The `dashboard` input: `{ url }` to send to and the token's audience (the
// parsed URL's origin and path: host lowercased, default port dropped, no
// trailing slash), `{ warning }` when it cannot be used, or `{}` when empty.
export function dashboardUrl(given) {
  const text = String(given || "").trim();
  if (!text) return {};
  const bad = (why) => ({ warning: `input dashboard: ${why}; no receipt is sent` });
  let u;
  try {
    u = new URL(text);
  } catch {
    return bad("not a URL");
  }
  if (!(u.protocol === "https:" || (u.protocol === "http:" && LOCAL.includes(u.hostname)))) {
    return bad("must be https://");
  }
  if (u.username || u.password) return bad("must not hold credentials");
  if (/[?#\s]/.test(text)) return bad("must have no query, fragment or spaces");
  return { url: u.origin + u.pathname.replace(/\/+$/, "") };
}

// The receipt's body. `digest`: the hex sha256 of manifest.json's bytes, by
// which the server matches the receipt to the uploaded evidence.
export function receiptBody(env, digest) {
  return {
    v: 1,
    run: `${env.GITHUB_REPOSITORY}#${env.GITHUB_RUN_ID}.${env.GITHUB_RUN_ATTEMPT || "1"}`,
    job: env.GITHUB_JOB || "",
    manifest: `sha256:${digest}`,
  };
}

// With `network: on` and clampd/action/finalize, the post step sends
// nothing, so a `dashboard` given to clampd/action itself is not used.
export function finalizedDashboardWarning(inputs) {
  if (!inputs?.dashboard) return null;
  return "input dashboard of clampd/action is not used: clampd/action/finalize uploaded the evidence; " +
    "set dashboard on clampd/action/finalize in network mode";
}

// `promise`, or the signal's reason once it aborts, whichever is first.
function within(promise, signal) {
  return new Promise((resolve, reject) => {
    const stop = () => reject(signal.reason);
    if (signal.aborted) return stop();
    signal.addEventListener("abort", stop, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener("abort", stop));
  });
}

const short = (s) => String(s || "").split("\n")[0].slice(0, 80);

// Send the receipt. Never throws: every failure is one warning, and neither
// the token nor the response body is ever logged. `deps`: `getIDToken`,
// `setSecret`, `fetch`, `info`, `warning`, and `timeoutMs` for tests. One
// deadline covers the token request and the POST.
export async function sendReceipt(given, digest, env, deps) {
  const { url, warning } = dashboardUrl(given);
  if (warning) deps.warning(warning);
  if (!url) return;
  const host = new URL(url).host;
  if (!env.ACTIONS_ID_TOKEN_REQUEST_URL) {
    deps.warning("Receipt not sent: the job needs permissions: id-token: write to send a receipt");
    return;
  }
  const ms = deps.timeoutMs ?? RECEIPT_TIMEOUT_MS;
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(new DOMException("timed out", "TimeoutError")), ms);
  try {
    const token = await within(Promise.resolve().then(() => deps.getIDToken(url)), ac.signal);
    deps.setSecret(token);
    const res = await deps.fetch(`${url}${RECEIPT_PATH}`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify(receiptBody(env, digest)),
      redirect: "error",
      signal: ac.signal,
    });
    if (res.ok) deps.info(`Receipt sent to ${host}`);
    else deps.warning(`Receipt to ${host} not sent: HTTP ${res.status} ${short(res.statusText)}`.trimEnd());
  } catch (e) {
    const why = e?.name === "TimeoutError" || ac.signal.aborted ? `no answer in ${ms / 1000} s` : short(e?.message);
    deps.warning(`Receipt to ${host} not sent: ${why}`);
  } finally {
    clearTimeout(timer);
  }
}
