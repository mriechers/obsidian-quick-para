# Vault tools

Plugin-agnostic tools for testing against a copy of a real vault. They have no dependency on Quick PARA, and none of them writes to the source vault.

| Tool | What goes in | What comes out | Model? |
|---|---|---|---|
| `vault-derive.js` | A git-tracked vault and a commit | A disposable copy with a clean one-commit git baseline | No, deterministic |
| `vault-writes.js` | A vault folder | A snapshot of every file's hash and mtime, and a diff between two snapshots | No, deterministic |
| `apply-manifest.js` | A derived vault and a bulk-move manifest (obsidian-PARA-skills `BULK-MOVES.md`, version 1) | One commit on a `moves/<id>` branch: notes moved, listed keys set, history appended | No, deterministic |
| `run-test.js` | A derived vault, a scenario (`startup`, `merge` or `hand`), the plugins to switch on, a plugin build | For `startup`/`merge`, a pass/fail result in `~/test-vaults/results/`, and the observed writes kept on a `run/…` branch | No, deterministic; you open and close Obsidian when asked |

## Safety rules the tools enforce

- **Never inside a synced folder.** `vault-derive` refuses `~/Documents`, `~/Desktop`, iCloud Drive, every folder in Syncthing's config, and anything overlapping the source vault.
- **No credentials.** The plugin settings files that hold tokens (Local REST API, Readwise, Toggl) are never copied. The list is `CREDENTIAL_FILES` in `lib.js`.
- **No history.** The copy is taken with `git archive`, so it carries the files at one commit and none of the source's git history.
- **Every plugin off.** The copy's baseline enables no community plugins, so opening it in Obsidian by any route starts none of them. Each run switches on only the plugins it names (`--plugins`). Obsidian Git and Local REST API are refused even when named: Git would commit inside the test repo, and Local REST API would compete with the live vault for its port.

## Derive a test vault

```bash
node scripts/vault-tools/vault-derive.js \
  --source ~/MarkBrain \
  --commit <sha> \
  --dest ~/test-vaults/markbrain-derived/<sha>-<yyyymmdd>
```

The destination must be empty or missing. The copy gets `.vault-derive.json` (source, commit, file count, what was left out, and the source's enabled plugins as `sourcePlugins`) and a fresh git repo with one `baseline` commit.

**Finding writes in a derived vault:** after any test run, `git -C <dest> status --short` lists every file a plugin changed, added or deleted, compared with the baseline. `git -C <dest> diff` shows exactly what changed. To reset for the next run: `git -C <dest> checkout -- . && git -C <dest> clean -fd`.

## Detect writes without git

`vault-writes.js` catches what git can't: a file rewritten with identical content (new mtime, same hash). Sync tools may still react to that.

```bash
node scripts/vault-tools/vault-writes.js snapshot <vault> before.json
# ...open the vault in Obsidian, wait...
node scripts/vault-tools/vault-writes.js snapshot <vault> after.json
node scripts/vault-tools/vault-writes.js diff before.json after.json
```

`diff` lists `added`, `removed`, `contentChanged` and `touchedOnly`, and exits 0 only when there are no writes (`touchedOnly` doesn't count as a write). Keep snapshot files outside the vault so they don't show up as changes.

## Run the bulk-move safety test (#37)

**What it answers:** after a bulk-move PR merges, does Quick PARA rewrite any note? Pass = **zero note writes**.

**One-time setup** (already done for `e659a76-20261222`):

```bash
V=~/test-vaults/markbrain-derived/e659a76-20261222
node scripts/vault-tools/vault-derive.js --source ~/MarkBrain --commit e659a76 --dest "$V"
node scripts/vault-tools/apply-manifest.js "$V" ~/MarkBrain/.claude/bulk-moves/2026-12-22-meetings.json
npm run build   # master's build, which run 1-2 and 5 install
```

`apply-manifest` refuses to change anything if any note's content differs from what the manifest was planned against.

**Where to run:** in a Terminal window (not a `!` command inside Claude Code, which can't press Enter), from the repo folder: `cd ~/Developer/obsidian-quick-para`. Paste one command at a time; each one waits for you between steps.

**What counts as a failure:** an existing note that was changed, deleted or renamed. A brand-new note, such as the daily note Obsidian creates on startup when the vault's "open on startup" setting is "daily note", is listed separately and doesn't fail the run.

**The runs.** Each one starts from the clean baseline, and the script tells you when to open and close the vault in Obsidian. It never touches the Obsidian app itself. Obsidian Git and Local REST API are never enabled.

| # | Command (after `V=…` above) | What it measures | Expected |
|---|---|---|---|
| 1 | `node scripts/vault-tools/run-test.js "$V" startup --plugins qp --build .` | master, opening the vault | 0 note writes |
| 2 | `node scripts/vault-tools/run-test.js "$V" merge --branch moves/2026-12-22-meetings --plugins qp --build .` | master, bulk merge while open. **The gate for obsidian-PARA-skills bulk PRs.** | 0 note writes |
| 3 | `node scripts/vault-tools/run-test.js "$V" startup --plugins qp --build .worktrees/legacy-deployed` | the build MarkBrain runs today | recorded |
| 4 | `node scripts/vault-tools/run-test.js "$V" merge --branch moves/2026-12-22-meetings --plugins qp --build .worktrees/legacy-deployed` | the same, bulk merge | recorded (likely writes) |
| 5 | `node scripts/vault-tools/run-test.js "$V" merge --branch moves/2026-12-22-meetings --plugins full --build .` | your full plugin set with master | informational |
| 6 | `node scripts/vault-tools/run-test.js "$V" merge --branch moves/2026-12-22-meetings --plugins control` | full set without Quick PARA | subtract from run 5 |

Startup runs wait 60 s after you say the vault has loaded; merge runs wait 10 s, merge, then wait 180 s (`--wait` changes it).

**Reading a result:** the script prints the note writes, notes touched with identical content, and other changed files (Obsidian's own config and caches). `git -C "$V" show run/<id>` shows exactly what was written. Results are JSON files in `~/test-vaults/results/`.

## Check something by hand

For a check only you can do in Obsidian, such as dragging a note into another folder, the `hand` scenario sets up the run, waits while you act, then shows every change and resets the vault:

```bash
node scripts/vault-tools/run-test.js "$V" hand --plugins qp --build .
```

`--plugins` takes `none`, `qp` (Quick PARA alone), `full`, `control`, or a comma-separated list of plugin ids from the source vault, e.g. `quick-para,obsidian-tasks-plugin`. An id the vault doesn't have is refused, so a typo can't silently leave a plugin off.

When you close the window, the script lists every changed file (`R` moved, `M` edited, `A` new, `D` deleted) and prints the changes inside notes. There's no pass/fail: compare what changed with what you expected. The changes stay on a `run/hand-…` branch.

**The test-vault check before a MarkBrain deploy** (AGENTS.md) is this scenario: drag one note between PARA folders, and expect that note to show as `R` with exactly one new `para_history` entry, plus today's daily note as `A`.

## Tests

`npm test` covers the refusal rules, exclusions, diff logic, plugin modes (including named lists and the Git/REST refusal), the plugins-off baseline, and status parsing (`test/vault-tools.test.js`), and the manifest apply (`test/apply-manifest.test.js`).
