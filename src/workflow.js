// Whether the agent shares its job with later steps (clampd-design OI-225):
// read from the job's workflow file with a line-based scan of the job's
// `steps:` list, no YAML parser. Anything it cannot read is "don't know",
// and the action then says nothing. Tested in test/workflow.test.js.

// The agent actions and CLIs clampd-control recognises
// (sources/github/jobs.ts), kept the same.
const AGENT_ACTIONS = [
  "anthropics/claude-code-action",
  "anthropics/claude-code-base-action",
  "openai/codex-action",
  "google-github-actions/run-gemini-cli",
];
const AGENT_CLI = /^(?:npx (?:-y |--yes )?)?(@anthropic-ai\/claude-code|claude|@openai\/codex|codex|@google\/gemini-cli|gemini)(?:@\S*)?(?:\s|$)/;

export const SHARED_JOB_WARNING = "steps after the agent in this job can be influenced by it; only the evidence chain " +
  "and what the receipt proves hold — run the agent in its own job (docs/guide/ci.md)";

// The workflow file's path in the workspace, from GITHUB_WORKFLOW_REF
// (`owner/repo/.github/workflows/x.yml@ref`); null when it is not that.
export function workflowPath(ref) {
  const m = /^[^/]+\/[^/]+\/(\.github\/workflows\/[^@]+)@/.exec(String(ref || ""));
  return m && !m[1].split("/").includes("..") ? m[1] : null;
}

const indent = (l) => l.length - l.trimStart().length;
// Longer lines are not read (a step's keys are short).
const MAX_LINE = 8 << 10;
// A line without its comment: `#` at the start or after a space, outside
// quotes. One pass over the line.
function uncomment(l) {
  let quote = null;
  for (let i = 0; i < l.length; i++) {
    const c = l[i];
    if (quote) {
      if (c === quote) quote = null;
    } else if (c === '"' || c === "'") {
      quote = c;
    } else if (c === "#" && (i === 0 || l[i - 1] === " " || l[i - 1] === "\t")) {
      return l.slice(0, i).trimEnd();
    }
  }
  return l.trimEnd();
}
const scalar = (v) => v.trim().replace(/^(["'])(.*)\1$/, "$2");

// The steps of job `job` in workflow text: each `{ name, uses, run }` (`run`
// the whole script, a block's indentation removed); null when the job or its
// steps cannot be found.
export function jobSteps(text, job) {
  const lines = String(text).split(/\r?\n/).map((l) => (l.length > MAX_LINE ? "" : uncomment(l)));
  const next = (from, pred) => {
    for (let i = from; i < lines.length; i++) if (lines[i].trim() && pred(lines[i], i)) return i;
    return -1;
  };
  const jobs = next(0, (l) => indent(l) === 0 && /^jobs\s*:\s*$/.test(l));
  if (jobs < 0) return null;
  const first = next(jobs + 1, () => true);
  if (first < 0 || indent(lines[first]) === 0) return null;
  const keyAt = indent(lines[first]);
  const name = (l) => /^\s*(["']?)([^"':]+)\1\s*:\s*$/.exec(l)?.[2];
  const start = next(jobs + 1, (l) => (indent(l) === 0) || (indent(l) === keyAt && name(l) === job));
  if (start < 0 || indent(lines[start]) === 0) return null;
  // The job's own keys, up to the next job.
  const end = next(start + 1, (l) => indent(l) <= keyAt);
  const body = lines.slice(start + 1, end < 0 ? lines.length : end);
  const childAt = body.find((l) => l.trim()) ? indent(body.find((l) => l.trim())) : -1;
  const s = body.findIndex((l) => indent(l) === childAt && /^\s*steps\s*:\s*$/.test(l));
  if (s < 0) return null;
  const steps = [];
  let item = -1;
  let keys = -1;
  let block = null;
  for (const l of body.slice(s + 1)) {
    if (!l.trim()) continue;
    const at = indent(l);
    const dash = /^\s*-(\s+|$)/.exec(l);
    if (item < 0) {
      if (!dash) return null;
      item = at;
    }
    if (at < item || (at === item && !dash)) break;
    if (at === item && dash) {
      steps.push({ name: "", uses: "", run: "" });
      keys = dash[0].length;
      block = null;
      const rest = l.slice(dash[0].length);
      if (!rest.trim()) {
        keys = -1;
        continue;
      }
    }
    const step = steps[steps.length - 1];
    const text = at === item ? l.slice(keys) : l.trimStart();
    const col = at === item ? keys : at;
    if (keys < 0) keys = col;
    if (block) {
      if (col > block.at) {
        if (block.lines === 0) block.from = at;
        step.run += `${block.lines++ ? "\n" : ""}${l.slice(Math.min(block.from, at))}`;
        continue;
      }
      block = null;
    }
    if (col !== keys) continue;
    const kv = /^([A-Za-z_-]+)\s*:\s*(.*)$/.exec(text);
    if (!kv) continue;
    if (kv[1] === "uses") step.uses = scalar(kv[2]);
    if (kv[1] === "name") step.name = scalar(kv[2]);
    if (kv[1] === "run") {
      if (/^[|>][-+0-9]*$/.test(kv[2].trim())) block = { at: col, from: 0, lines: 0 };
      else step.run = scalar(kv[2]);
    }
  }
  return steps.length ? steps : null;
}

const action = (uses) => uses.split("@")[0].toLowerCase();
const isAgent = (s) => AGENT_ACTIONS.includes(action(s.uses)) || AGENT_CLI.test(s.run.split("\n")[0]);
const isFinalize = (s) => action(s.uses) === "clampd/action/finalize";

// Whether a step other than clampd/action/finalize comes after the agent's:
// the first recognised agent step after clampd/action, else the first step
// after it that is not finalize. False when there is no such step.
export function sharesJob(steps) {
  const at = (steps || []).findIndex((s) => action(s.uses) === "clampd/action");
  if (at < 0) return false;
  const after = steps.slice(at + 1);
  let agent = after.findIndex(isAgent);
  if (agent < 0) agent = after.findIndex((s) => !isFinalize(s));
  return agent >= 0 && after.slice(agent + 1).some((s) => !isFinalize(s));
}

// How a step calls `ci finalize` so that it is the workflow's own step (doc
// 16 N5); the same words as clampd's refusal.
export const FINALIZE_HINT = "call `ci finalize` from the step's own run: script (/usr/bin/sudo -n " +
  "/usr/local/lib/clampd/clampd ci finalize) or through clampd/action/finalize, never from a script, make " +
  "target or wrapper such as timeout or env";

const FINALIZE = /\bci\s+finalize\b/;
// A direct call: the simple command itself, at the script's top level, then
// only redirections, or `;`, `&&`, `||` and what follows.
const DIRECT = /^\/usr\/bin\/sudo -n \S+ ci finalize(?:\s+\d?>>?&?\s*\S+)*\s*(?:(?:;|&&|\|\|).*)?$/;

// Whether a step's `run:` calls `ci finalize` in a way clampd refuses: not
// as the script's own top-level command (in a function, a subshell, `$( )`,
// a pipeline, `bash -c`, after `timeout`, `env` or `make`, or with bare
// `sudo`).
export function strayFinalize(run) {
  // Continued lines are one command.
  const lines = String(run || "").replace(/\\\n\s*/g, " ").split("\n");
  let nested = 0;
  for (const raw of lines) {
    const l = raw.trim();
    const opens = /^(?:function\s+\w+|\w+\s*\(\s*\))\s*\{?\s*$/.test(l) || /^\(/.test(l) && !/\)\s*$/.test(l);
    if (FINALIZE.test(l) && (nested > 0 || opens || !DIRECT.test(l))) return true;
    if (opens) nested++;
    else if (nested > 0 && /^[})]/.test(l)) nested--;
  }
  return false;
}

// The steps that would call `ci finalize` where clampd refuses it: the
// step's name, or its number (from 1).
export function strayFinalizeSteps(steps) {
  return (steps || []).flatMap((s, i) => (strayFinalize(s.run) ? [s.name || `step ${i + 1}`] : []));
}
