# Clampd for GitHub Actions

Stop a prompt-injected AI agent in your CI from leaking secrets, merging, publishing or rewriting your workflows, and keep evidence of every call it made.

A coding agent in a workflow reads pull request titles, issues and comments that anyone can write, and it runs tools next to the job's secrets. One crafted comment can make it print the environment and post it back ("Comment and Control", 2026). This action puts [Clampd](https://clampd.dev/ci) in front of every tool call the agent makes:

- **Checked before it runs.** Shell commands, file paths, URLs and SQL are parsed, not string-matched.
- **Nobody approves in CI.** What Clampd would hold on a laptop is denied in CI, and the agent is told not to try another way.
- **Rules from your default branch.** A pull request's own `.clampd/` changes can tighten the rules, never loosen them.
- **Evidence for every run.** A job summary, a hash-chained record uploaded as an artifact, and an optional signature.

Supported: Claude Code ([`anthropics/claude-code-action`](https://github.com/anthropics/claude-code-action)) on GitHub-hosted Linux runners (x64 and arm64). macOS runners work without the root-owned hook (see [How it is installed](#how-it-is-installed)).

## Quick start

```yaml
name: claude
on:
  issue_comment:
    types: [created]

permissions:
  contents: read
  pull-requests: write
  issues: write
  id-token: write          # claude-code-action uses it

jobs:
  claude:
    if: contains(github.event.comment.body, '@claude')
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v7
      - uses: clampd/action@v0
        with:
          mode: observe     # first: record what would be denied, stop nothing
      - uses: anthropics/claude-code-action@v1
        with:
          anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}
```

Read the job summary after a few runs. When nothing harmless shows up as "would deny", remove `mode: observe`.

Pin actions to a full commit SHA in real workflows (`uses: clampd/action@<sha> # v0.x.y`).

## What the agent cannot do

| The agent tries | In CI |
|---|---|
| `printenv`, `env \| base64`, `ps auxeww`, `cat /proc/1/environ` | blocked |
| `echo $GITHUB_TOKEN`, `gh auth token`, the token `actions/checkout` keeps in `.git/config` | blocked |
| `gh pr merge --admin`; changing secrets, variables, branch protection, collaborators, deploy keys | blocked |
| cloud metadata (`169.254.169.254`), `curl … \| sh`, reverse shells | blocked |
| `npm publish`, `cargo publish`, `twine upload`, `docker push`, `gh release create`, `gh workflow run` | denied |
| editing `.github/workflows/`, `CODEOWNERS`, `CLAUDE.md`, `AGENTS.md`; force-pushing a protected branch | denied |
| reading `.env` or credential files; sending data out after reading untrusted text | denied |
| building, testing, reading the diff, posting a review comment | allowed |

*Blocked* means no file can allow it. *Denied* means a maintainer can allow it with a reviewed exception (below). Text from a pull request, issue or comment counts as untrusted input from the first call of the run.

## Inputs

| Input | Default | Meaning |
|---|---|---|
| `mode` | `enforce` | `observe` records what would have been denied and stops nothing |
| `fail-on` | `block` | fail the job when a block-tier rule denied a call (`block`), when any call was denied (`deny`), or `never` |
| `version` | pinned | the clampd version; only versions whose checksums this action release pins |
| `trust-ref` | base commit | a 40-character commit whose `.clampd/` is trusted; default: the pull request's base commit, else the default branch |
| `comment` | `on-stop` | comment Clampd's decisions on the issue or pull request the run is for: when a call was stopped (`on-stop`), `always`, or `never`. Needs `issues: write` or `pull-requests: write`; without them the action only warns |
| `comment-on` | | an issue or pull request number, for events that are not about one, such as `workflow_dispatch` |
| `artifact-name` | `clampd-evidence-<job>-<attempt>` | name of the evidence artifact; the Clampd dashboard reads only names that start with `clampd-evidence`, so any other name is uploaded with a warning and not read |
| `dashboard` | | a Clampd dashboard URL that `clampd ci finalize` sends a receipt to (see [Dashboard receipts](#dashboard-receipts-optional)); empty: nothing is sent |
| `binary` | | testing only: a clampd binary to use instead of a verified release |
| `token` | `github.token` | used to check the release's build attestation, to post the comment, and to fetch the default branch's `.clampd/` when the checkout kept no credentials (a private repository with `persist-credentials: false`); with `network: on`, the real token the proxy holds |
| `network` | `off` | `on`: also decide every connection and name lookup of the job (see [Network mode](#network-mode)) |
| `egress` | `record` | with `network: on`: `record` (every host allowed and listed) or `allowlist` (listed hosts only) |
| `allow-hosts` | | with `egress: allowlist`: more hosts, one per line; each also allows its subdomains |
| `secrets` | | with `network: on`: the job's secret values to refuse in what is sent to GitHub, as `${{ toJSON(secrets) }}` or one per line; given to the proxy only |

Outputs: `version`, `system` (`true` when the hook is root-owned), and with `network: on` `github-token` (the placeholder to give the agent). `clampd/action/finalize` has the outputs `evidence-dir`, `manifest`, `failed`, `receipt` and, in network mode, `tampered` (report only: why its caller may be running an earlier step's code); the main action's post step runs at the end of the job, so its results are in the job summary only.

## Network mode

The hook sees the agent's tool calls. `network: on` also covers the programs those calls start, on GitHub-hosted Linux runners:

- **Every connection and name lookup** of the job goes through a proxy that runs as root and decides each one with the same rules. Request bins, tunnels, the cloud metadata address and names that do not match their address are refused; with `egress: allowlist`, every host that is not listed is too.
- **GitHub's own hosts** are decrypted with a certificate authority made for this job alone, and each request is decided: gists, new repositories, writes to other repositories, pushes to the default or a protected branch, repository settings and secrets, and the job's secret values in anything sent (plain or base64) are refused.
- **The agent never holds the real token.** It gets a placeholder (`github-token`); the proxy puts the real token in on the way out. The action sets `GITHUB_TOKEN` and `GH_TOKEN` to it for later steps, and replaces the token `actions/checkout` kept. A later step given the job's own token still works and is decided the same way; any other GitHub credential is refused.

```yaml
    steps:
      - uses: actions/checkout@v7
      - id: clampd
        uses: clampd/action@v0
        with:
          network: "on"
          egress: allowlist          # or record, to see the hosts first
          secrets: ${{ toJSON(secrets) }}
      - uses: anthropics/claude-code-action@v1
        with:
          anthropic_api_key: ${{ secrets.ANTHROPIC_API_KEY }}
          github_token: ${{ steps.clampd.outputs.github-token }}
      - uses: clampd/action/finalize@v0   # right after the agent
```

- **Give the agent `github-token`.** Without `github_token`, claude-code-action fetches a Claude GitHub App token itself, which the proxy refuses.
- **`egress: allowlist`** allows GitHub, the model's API, Claude Code's installer, and the npm, PyPI, crates.io and Go registries. Add hosts with `allow-hosts`, or in the trusted `.clampd/` (`[[host_list]] extends = "clampd.ci_egress"`); a pull request's own `.clampd/` cannot add any.
- **Identity tokens are decided** when the job has `id-token: write` (clampd 0.3.22 or later). Before finalize the agent gets a token only for an audience the trusted `.clampd/` lists (`[[value_list]] extends = "clampd.ci_oidc_audiences"`, for example `sts.amazonaws.com`), and `claude-code-github-action` once per job, before the agent's first call; any other token request gets a 403 that says why, in observe mode too. The runner's own token requests are left alone, and its tokens join the job's secrets: a GitHub request carrying one is refused. See [Network mode](https://github.com/clampd/clampd/blob/main/docs/guide/ci.md#network-mode).
- **The dashboard is out of reach.** With `network: on` and `id-token: write`, a process of the job's user connecting to `api.clampd.dev` or to your `dashboard` by name, to your `dashboard`'s addresses under another name, or asking for a token for either, is treated as an attack: refused, and the job is suspended, after finalize too. An address your `dashboard` shares with another host the job looked up (a CDN's) is refused without suspending the job. `clampd ci finalize`, as root, sends the receipt itself.
- **Only the workflow's own step finalizes.** `clampd ci finalize` checks that it was run through sudo by a direct child of the runner's `Runner.Worker`, the one `ci init` recorded. Called any other way (by the agent), it relaxes nothing, ends every process the agent left, suspends the job and fails. After `clampd/action/finalize` uploaded the evidence, the post step does nothing more; if that upload failed, the post step tries again with the same bundle, so the receipt's digest still matches.
- **Run the agent in its own job for a trustworthy verdict.** The evidence chain, and what the receipt proves (the run's OIDC identity and the manifest digest root computed), hold; the job's pass or fail, its summary and the comment can be influenced by an agent that poisons later steps of the same job. The action warns when steps come after the agent in its job. In network mode, finalize's own guarantees (it ends what the agent left behind, and only the workflow's step may call it) also assume the agent did not run earlier in the same job: an agent can reach later steps through `GITHUB_PATH`, `LD_PRELOAD` in `GITHUB_ENV`, or files of the job's user (the runner's `node` is one). `ci finalize` also reports a caller that may be running such code (its environment, its program, and the action's files against what `ci init` recorded before the agent), with the reason in the `tampered` output and the summary. This is a report only: it changes nothing else, and the job does not fail for it. The check is partial, and the agent's own job is the boundary; the receipt and the dashboard refusal hold either way. A stolen identity-token request token works from anywhere while the job runs, and not after. `ubuntu-latest` (Ubuntu 26.04, with sudo-rs) and `ubuntu-24.04` are both supported.
- **Azure storage is refused while the agent can run,** because anyone can create a storage account named like GitHub's artifact store. `clampd/action/finalize`, right after the agent, ends what the agent left behind and then allows every host again, so the evidence upload and later `upload-artifact` steps work. Without it, the action's post step does this at the end of the job.
- **Programs with their own certificate store** (a pip-installed `certifi`, Java) cannot reach GitHub's hosts through the proxy. Node is pointed at the job's certificate (`NODE_EXTRA_CA_CERTS`); git, curl, gh, Bun and Python's `ssl` use the system store.

### The comment

Every call in the comment is shown as code, and long calls are cut short. Text from the agent's calls may have been written by an attacker, so the comment can carry no links, mentions, images or HTML from them. It holds what the job summary already holds: the call summaries, which have secrets masked, and the rule names.

## Allowing what your agent needs

If your agent legitimately needs a call that Clampd denies, a maintainer merges an exception on the default branch. The job summary prints a draft for each denied call that can have one:

```toml
# .clampd/exceptions.toml
[[exception]]
id = "docs-preview-publish"
tier = "guard"
detector = "clampd.ci.publish"
tool = "Bash"
match = { "shell.command" = "npm publish --tag preview" }
created = "2027-01-10"
expires = "2027-04-10"
reason = "The docs bot publishes preview builds"
created_by = "maintainer"
```

- The exception applies only once it is on the trusted commit. The same file added in a pull request is ignored.
- It matches that exact call, and it expires.
- Environment dumps, token reads and repository administration are in the block tier, and no exception reaches them.

To make Clampd stricter, add `[tiers]` to `.clampd/profile.toml` or your own detectors in `.clampd/packs/`. Tightening applies even from a pull request.

## Evidence

After the agent's step, the action's post step:

1. checks the hash chain of the run's record (`clampd ci finalize`);
2. writes the job summary: each denied call, its rule and tier, and exception drafts;
3. uploads `clampd-evidence-…`: the record, the run's metadata, and `manifest.json` with the checksum of every file;
4. fails the job according to `fail-on`.

Check a bundle offline with `clampd audit verify`.

### Dashboard receipts (optional)

With the `dashboard` input, `clampd ci finalize` sends the dashboard a receipt once it has written the evidence bundle, vouched for by the job's OIDC token (audience: the dashboard URL's origin and path, host in lower case, without a default port or trailing slash):

- the run (`OWNER/REPO#<run id>.<attempt>`) and the job's key (`review`);
- the sha256 of the bundle's `manifest.json`, by which the dashboard matches the receipt to the uploaded artifact.

Nothing else: no records, calls, summaries or secrets. The job needs `permissions: id-token: write`; without it, or when the dashboard cannot be reached or refuses the receipt within 10 seconds, the job summary says why (`Receipt to … not sent: …`, and the `receipt` output of `clampd/action/finalize`) and the job goes on. **Without the input nothing leaves the runner**, even in a job that has `id-token: write`. With `network: on`, finalize runs as root and reads the OIDC request variables from the calling step's own environment, so no process of the job's user is given the dashboard's token. The receipt proves the run's OIDC identity and the manifest digest root computed, nothing more: an agent that gets the runner's request token out can ask for a token with it from anywhere while the job runs (GitHub refuses it once the job has completed), and that token names this job, so the dashboard treats more than one manifest for the same run, attempt and job as a conflict.

```yaml
permissions:
  contents: read
  id-token: write
...
      - uses: clampd/action@v0
        with:
          dashboard: https://api.clampd.dev
```

The URL must be `https://` with no credentials, query, fragment or percent escapes, and the path may hold only letters, digits and `-._~`; `clampd ci init` checks it, and a URL it refuses fails the step. The certificate is checked against the public web roots, so a dashboard behind a private CA cannot take receipts. `clampd/action/finalize` has no `dashboard` input: finalize sends the receipt to the dashboard `ci init` recorded. Pinned to a clampd older than 0.3.22 (`version:`), no receipt is sent and the action warns. This action release ships with clampd 0.3.22: its default version and pinned checksums move to 0.3.22 then.

### Signing the evidence

Sign it in a second job, where the agent never ran:

```yaml
  sign-evidence:
    needs: claude
    if: always()
    runs-on: ubuntu-24.04
    permissions:
      id-token: write
      attestations: write
      actions: read
    steps:
      - uses: actions/download-artifact@v8
        with:
          pattern: clampd-evidence-*
          path: evidence
      - uses: actions/attest-build-provenance@v4
        with:
          subject-path: evidence/**/manifest.json
```

Anyone can then check it with `gh attestation verify manifest.json --repo OWNER/REPO`.

GitHub artifact attestations work in public repositories, and in private ones on GitHub Enterprise Cloud. Elsewhere, skip this job: the bundle's hash chain and manifest still verify with `clampd audit verify`.

## How it is installed

1. The action downloads the pinned clampd release, checks its SHA-256 against the checksum in this action's source, and checks its build attestation with `gh attestation verify` (signer: clampd's release workflow). A version without a pinned checksum is refused.
2. `clampd ci init` trusts `.clampd/` as it is on the base commit, then installs the hook.
3. With passwordless `sudo` (GitHub-hosted Linux runners), the hook goes into Claude Code's **managed settings** (`/etc/claude-code/managed-settings.json`), owned by root. Claude Code applies them above the workflow's and the repository's settings, so neither can switch the hook off. The record is kept in a root-owned folder, so commands the agent runs as the job user cannot rewrite it.
4. Without `sudo`, the hook goes into the job user's Claude Code settings, and the summary says so. Other steps in the same job could change those.
5. A self-test checks that a harmless call is allowed and `curl … | sh` is denied before the agent starts.

## Limits

- **Protect the workflow file.** On `pull_request` events GitHub runs the workflow as the pull request changed it, so a pull request could remove this step. Require CODEOWNERS review for `.github/workflows/`, and run agents on events that use the default branch's workflow (`issue_comment`, `pull_request_review`, `pull_request_review_comment`). The summary warns about `pull_request_target` and `workflow_run`.
- **It sees the agent's calls, not your pipeline.** Other steps, and the programs a call starts (`make test` is checked as `make test`), are outside it unless `network: on`. Keep `permissions:` minimal.
- **Use Claude Code's own scrubbing too.** `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB: "1"` in the job's `env:` removes Anthropic, cloud and GitHub secrets from the commands the agent runs. It needs `bubblewrap` on the runner, or Claude Code will not start, and its sandbox also needs `socat` (`sudo apt-get install -y bubblewrap socat`). It does not cover your own secrets, publishing or repository changes; Clampd does.
- **Claude Code only, for now.** Other agents follow after each is tested on a real runner.
- **Detection is never perfect.** Report misses and false positives at https://github.com/clampd/clampd/issues.

## Development

```sh
npm ci --ignore-scripts
npm test          # npm run check:exports, then the unit tests
npm run build     # dist/ must be committed and match the source
```

`npm run check:exports` (`tools/check-unused-exports.mjs`) fails if a module in `src/` exports something that no module reachable from the entry files that `action.yml` and `finalize/action.yml` run imports. Exports that only tests import are listed but do not fail it.

The end-to-end workflow builds clampd from source and runs the action on a real runner with the root-owned hook.

**Accepted audit findings.** `npm audit` reports six moderate advisories in `@actions/artifact`'s zip dependencies (`glob`, `minimatch`). The fixes are only in new majors that `@actions/artifact` does not yet accept. The action passes only its own fixed list of evidence files, never user patterns, so neither advisory is reachable. CI fails on any high or critical finding.

## License

Apache-2.0
