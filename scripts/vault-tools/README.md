# Vault tools

Plugin-agnostic tools for testing against a copy of a real vault. They have no dependency on Quick PARA, and none of them writes to the source vault.

| Tool | What goes in | What comes out | Model? |
|---|---|---|---|
| `vault-derive.js` | A git-tracked vault and a commit | A disposable copy with a clean one-commit git baseline | No, deterministic |
| `vault-writes.js` | A vault folder | A snapshot of every file's hash and mtime, and a diff between two snapshots | No, deterministic |

## Safety rules the tools enforce

- **Never inside a synced folder.** `vault-derive` refuses `~/Documents`, `~/Desktop`, iCloud Drive, every folder in Syncthing's config, and anything overlapping the source vault.
- **No credentials.** The plugin settings files that hold tokens (Local REST API, Readwise, Toggl) are never copied. The list is `CREDENTIAL_FILES` in `lib.js`.
- **No history.** The copy is taken with `git archive`, so it carries the files at one commit and none of the source's git history.

## Derive a test vault

```bash
node scripts/vault-tools/vault-derive.js \
  --source ~/MarkBrain \
  --commit <sha> \
  --dest ~/test-vaults/markbrain-derived/<sha>-<yyyymmdd>
```

The destination must be empty or missing. The copy gets `.vault-derive.json` (source, commit, file count, what was left out) and a fresh git repo with one `baseline` commit.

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

## Tests

`npm test` covers the refusal rules, the exclusions and the diff logic (`test/vault-tools.test.js`).
