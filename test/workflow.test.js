import { test } from "node:test";
import assert from "node:assert/strict";
import { FINALIZE_HINT, jobSteps, sharesJob, strayFinalize, strayFinalizeSteps, workflowPath } from "../src/workflow.js";

const WF = `name: review # the PR review
on: [pull_request]
permissions: { contents: read }
jobs:
  lint:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - run: npm test
  review:
    runs-on: \${{ matrix.os }}
    strategy:
      matrix:
        os: [ubuntu-latest]
        steps: [not, these]
    steps:
    # set up
    - uses: actions/checkout@v5
      with:
        persist-credentials: false
    - id: clampd
      uses: "clampd/action@v0"   # Clampd
      with:
        network: on
    - name: Review
      uses: anthropics/claude-code-action@v1
      with:
        prompt: |
          uses: not/a-step
    - uses: clampd/action/finalize@v0
    - name: Publish
      run: |
        echo "# not a comment" > out.txt
        gh release upload v1 out.txt
`;

test("the job's steps, past comments, matrices and nested keys", () => {
  assert.deepEqual(jobSteps(WF, "review"), [
    { name: "", uses: "actions/checkout@v5", run: "" },
    { name: "", uses: "clampd/action@v0", run: "" },
    { name: "Review", uses: "anthropics/claude-code-action@v1", run: "" },
    { name: "", uses: "clampd/action/finalize@v0", run: "" },
    { name: "Publish", uses: "", run: 'echo "# not a comment" > out.txt\ngh release upload v1 out.txt' },
  ]);
  assert.deepEqual(jobSteps(WF, "lint"), [
    { name: "", uses: "actions/checkout@v5", run: "" },
    { name: "", uses: "", run: "npm test" },
  ]);
  assert.equal(jobSteps(WF, "missing"), null);
  assert.equal(jobSteps("not: a workflow\n", "review"), null);
  // A reusable workflow's job has no steps.
  assert.equal(jobSteps("jobs:\n  call:\n    uses: o/r/.github/workflows/x.yml@v1\n", "call"), null);
});

test("a step after the agent is found; finalize is not one", () => {
  assert.equal(sharesJob(jobSteps(WF, "review")), true);
  const alone = WF.replace(/    - name: Publish[\s\S]*$/, "");
  assert.equal(sharesJob(jobSteps(alone, "review")), false);
  assert.equal(sharesJob(jobSteps(WF, "lint")), false, "no clampd/action");
  assert.equal(sharesJob(null), false);
});

test("the agent by its CLI, a composite action, or the first step after Clampd", () => {
  const steps = (...s) => s.map(([uses, run = ""]) => ({ name: "", uses, run }));
  assert.equal(sharesJob(steps(["clampd/action@v0"], ["./.github/actions/setup"], ["", "npx -y @anthropic-ai/claude-code -p hi"],
    ["clampd/action/finalize@v0"])), false, "a setup step before the agent's CLI");
  assert.equal(sharesJob(steps(["clampd/action@v0"], ["", "claude -p hi"], ["./.github/actions/report"])), true);
  assert.equal(sharesJob(steps(["clampd/action@v0"], ["./.github/actions/agent"], ["", "make"])), true);
  assert.equal(sharesJob(steps(["clampd/action@v0"], ["./.github/actions/agent"])), false);
});

test("a very long line is skipped, quickly", () => {
  const long = `    # ${"'\"".repeat(500_000)}`;
  const t0 = Date.now();
  const steps = jobSteps(WF.replace("    # set up", long), "review");
  assert.ok(Date.now() - t0 < 500, "linear");
  assert.equal(steps.length, 5);
  const t1 = Date.now();
  jobSteps(`jobs:\n  a:\n    steps:\n      - run: ${"# '".repeat(2000)}\n`, "a");
  assert.ok(Date.now() - t1 < 500);
});

test("the workflow file from GITHUB_WORKFLOW_REF", () => {
  assert.equal(workflowPath("o/r/.github/workflows/review.yml@refs/pull/7/merge"), ".github/workflows/review.yml");
  assert.equal(workflowPath("o/r/.github/workflows/../x@refs/heads/main"), null);
  assert.equal(workflowPath(""), null);
  assert.equal(workflowPath(undefined), null);
});

test("a ci finalize clampd would refuse is found; direct calls are not", () => {
  const good = [
    '/usr/bin/sudo -n /usr/local/lib/clampd/clampd ci finalize > "$RUNNER_TEMP/finalize.out"',
    "set +e\n/usr/bin/sudo -n /usr/local/lib/clampd/clampd ci finalize > out\ncode=$?\necho $code",
    "/usr/bin/sudo -n /usr/local/lib/clampd/clampd ci finalize\necho done",
    "/usr/bin/sudo -n /usr/local/lib/clampd/clampd ci finalize 2>&1 || true",
    "npm test",
    "",
  ];
  for (const r of good) assert.equal(strayFinalize(r), false, r);
  const bad = [
    "timeout 120 /usr/bin/sudo -n /x/clampd ci finalize",
    "env A=1 /usr/bin/sudo -n /x/clampd ci finalize",
    "nice /usr/bin/sudo -n /x/clampd ci finalize",
    "make finalize CMD='ci finalize'",
    "x=$(/usr/bin/sudo -n /x/clampd ci finalize)",
    "/usr/bin/sudo -n /x/clampd ci finalize | tee out",
    "(/usr/bin/sudo -n /x/clampd ci finalize)",
    "(\n  /usr/bin/sudo -n /x/clampd ci finalize\n)",
    'bash -c "/usr/bin/sudo -n /x/clampd ci finalize"',
    "fin() {\n  /usr/bin/sudo -n /x/clampd ci finalize\n}\nfin",
    "sudo -n /x/clampd ci finalize",
    "timeout 60 \\\n  /usr/bin/sudo -n /x/clampd ci finalize",
  ];
  for (const r of bad) assert.equal(strayFinalize(r), true, r);
  assert.match(FINALIZE_HINT, /^call `ci finalize` from the step's own run: script \(\/usr\/bin\/sudo -n /);
});

test("the steps that would be refused, by name or number, from run: blocks past comments", () => {
  const wf = `jobs:
  review:
    steps:
      - uses: clampd/action@v0
        with: { network: on }
      - name: Good
        run: |
          # finalize, as the step itself
          set +e
          /usr/bin/sudo -n /usr/local/lib/clampd/clampd ci finalize > out # ci finalize
          code=$?
      - run: timeout 120 /usr/bin/sudo -n /usr/local/lib/clampd/clampd ci finalize
      - name: Wrapped
        run: |
          finish() {
            /usr/bin/sudo -n /usr/local/lib/clampd/clampd ci finalize
          }
          finish
      - run: echo "# ci finalize is only mentioned in a comment"   # ci finalize
`;
  assert.deepEqual(strayFinalizeSteps(jobSteps(wf, "review")), ["step 3", "Wrapped", "step 5"]);
  assert.deepEqual(strayFinalizeSteps(null), []);
});
