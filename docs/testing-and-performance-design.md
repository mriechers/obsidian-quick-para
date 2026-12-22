# Testing and Vault Performance — Design Proposal

**Status:** proposal only, no code yet · **Date:** 2026-09-13 · **Branch:** `docs/agent-skills-and-para-domain`
**Request:** design a robust test suite for Quick PARA, plus plugin-agnostic tooling that gives a stable performance baseline for any vault, prompted by MarkBrain getting slow, especially on mobile. (Relayed through the PARA-extension-supervisor session.)
**Goal:** a clean resubmission to the Obsidian community directory (v1.0.1). v1.0.0 was rejected, most likely on plugin-guideline lint, so the test suite and CI gates should keep the plugin compliant as well as correct.

Vocabulary: domain terms follow [CONTEXT.md](../CONTEXT.md). Architecture terms (module, interface, seam, adapter) follow the architecture review.

---

## 1. Grounding facts (verified 2026-09-13)

| Fact | Evidence |
|---|---|
| There is no test runner. `package.json` has only `build` and `dev`. | `package.json` |
| `obsidian` on npm (1.11.4) contains type definitions only (`"main": ""`), so any Node `require('obsidian')` fails without a stub. | `node_modules/obsidian/package.json` |
| Only `src/index.js` and `src/performance-profiler.js` ship. The other `src/*.js` files are never loaded. | `esbuild.config.mjs`, `index.js:1-2` |
| Loading the real `src/index.js` in Node with a stubbed `obsidian` works. That's how the `loadSettings` crash was reproduced: a fresh install or any `data.json` without `projectUpdates` throws. | `index.js:2717-2722`; repro script in the session scratchpad |
| MarkBrain's own `quick-para/data.json` still has `projectUpdates`. That's why this vault doesn't crash, and why **it is not representative of a fresh install**. | `.obsidian/plugins/quick-para/data.json` |
| MarkBrain: 7,228 `.md` files, 3,730 other files, 954 MB total, `.obsidian` 19 MB, 119 notes over 200 KB. | `find`/`du`, excluding `.obsidian`, `.git`, `.trash` for file counts |
| Enabled plugins: better-word-count, cmdr, obsidian-kanban, obsidian-local-rest-api, kanban-tag-sync, quick-para, readwise-official, ribbon-snippets, obsidian-tasks-plugin, templater-obsidian, omnisearch. | `.obsidian/community-plugins.json` |
| The profiler has `start`/`end`/`recordDuration`/`increment`/`summarize`/`logSummary`, but its output only reaches the console. | `src/performance-profiler.js` |

### Plugin behaviours that could slow a vault (hypotheses, not measured)

1. **No `onLayoutReady` gate** (`index.js:2492-2544`). Obsidian can fire `create` for every file while the vault loads. Each one schedules a 500 ms-delayed `processFrontMatter` pass, so startup may touch all 7,228 notes.
2. **Self-triggering writes.** A tag write fires `modify`. The modify handler re-tags any file whose `ctime` is under 5 s, so new notes can be written two or three times.
3. **A thrown error on every tag write.** `profiler.isEnabled()` doesn't exist (`index.js:526`), so each successful write ends in `console.error` plus a counter increment.
4. **Sync amplification on mobile.** If startup rewrites frontmatter, every rewritten note becomes a sync upload on every device. This is the one to rule in or out first (see B2.3).

---

## 2. Principles

- **Never write to the real vault from any test or tool.** Live runs use a derived copy (B3). Bulk tagging rewrites frontmatter on every note it touches.
- **Measure before optimising.** The A/B protocol (B2) decides whether Quick PARA is even the cause.
- **Test at seams.** The unit tests below target the modules proposed in the architecture review (C1 split, C2 folder mapping, C3 note relocation, C4 task lines). The tests are the strongest argument for those seams.
- **Replace, don't layer.** Characterisation tests through the plugin instance come first, because they work today. They are replaced by module-level tests as each module is extracted.
- **Treat credentials as off-limits.** Tools report plugin `data.json` *sizes* only, never contents: `obsidian-local-rest-api` and `readwise-official` store tokens there.

---

## Track A — Plugin test suite

### A1. Runner: `node:test` (recommended)

| | `node:test` | Vitest |
|---|---|---|
| Dependencies | none (built into Node 20+) | vitest + vite |
| Works with the current CommonJS `require('obsidian')` | yes: a `--require` preload hooks `Module._load` (already proven by the repro) | aliasing mainly targets ESM imports; CommonJS `require` inside source needs extra setup |
| Watch, snapshots, UI | basic watch; snapshots in Node 22+ | richer |
| Fit today | plain CommonJS, no build step for tests | better if `src/` moves to ESM or TypeScript |

**Proposal:** `npm test` → `node --test --require ./test/support/obsidian-stub.js "test/**/*.test.js"`. Revisit Vitest if the source moves to ESM or TypeScript.

### A2. The `obsidian` stub and in-memory App adapter

- **`test/support/obsidian-stub.js`:** minimal `Plugin`, `Modal`, `Notice` (records messages so tests can assert on them), `PluginSettingTab`, `Setting`, `TFile`, `TFolder`.
- **`test/support/memory-app.js`:** an in-memory App adapter.
  - **vault:** a path → content map. `read`, `modify`, `create`, `rename` and `delete` emit the same events Obsidian does, and a flag simulates "layout not ready yet".
  - **`fileManager.processFrontMatter`:** parses front matter, applies the callback, and writes it back. This needs a YAML parser (`yaml` as a devDependency).
  - **`metadataCache`:** the minimum the plugin reads.
  - **Seam:** this adapter is the second one at the vault seam, next to real Obsidian. That makes the note-relocation seam (C3) a real seam rather than a hypothetical one.

### A3. Unit tests at the pure seams

Known defects become the first failing tests.

| Seam (architecture review) | Behaviour under test | Code today | First failing test |
|---|---|---|---|
| Settings (C5) | defaults, merge, migration, reset | `index.js:2702-2736` | fresh install and `{firstRun:false}` both throw |
| PARA folder mapping (C2) | path → PARA location; context tags; case rules; TEMPLATES exclusion | `index.js:387-425, 435, 1911-1917` | `"4 - archive/x.md"` is classified as Archive by tagging but not by task cancellation |
| Frontmatter computation (C3) | PARA property, context tags, `all` ordering, archived/created dates, tag stripping | `index.js:469-523` (closure) | no crash; `resources` tag stripped outside Archive, pending a decision |
| Task lines (C4) | open/done/cancelled across `-`, `*`, `+`; cancel transform; preview count equals changes | `index.js:1868-1890, 2014` | preview and cancel disagree on `- [ ]` with no text |
| Kanban sections (C6, only if Agenda is kept) | every `##` section parsed, including the last | `index.js:1371` | last section dropped (`\Z`) |

**Before C1**, the managers aren't exported, so tests go through the plugin instance: construct it with the memory App, call `onload`, and drive events. **After C1**, tests import each extracted module directly, and the matching plugin-instance tests are deleted.

### A4. Integration tests on the in-memory vault

These load the fixture vault (A5) into the memory App and run scenarios end to end:

- Create a note in `1 - PROJECTS/pbswi/` → PARA property `projects`, context tag `pbswi`.
- Rename it into `4 - ARCHIVE/` → PARA property `archive`, archived date stamped, context tags kept.
- Create a note under `3 - RESOURCES/TEMPLATES/` → untouched.
- Folders with different letter case, and a trailing `/` in settings.
- The startup storm: fire `create` for every fixture file before "layout ready" and **count frontmatter writes**. This is a regression test for hypothesis 1.
- Write count per new note (hypothesis 2).
- Bulk update over the whole fixture: writes, errors, and elapsed time from the profiler.

### A5. Fixture vault and generator

- **`test/fixtures/vault/`:** about 30 hand-written notes, checked in, each chosen for an edge case:
  - every PARA location, with nested subfolders and TEMPLATES
  - folders that differ only in letter case
  - notes with existing `para/*`, `resources`, `all` and `template` tags
  - malformed YAML, no front matter, empty files
  - a Project Dashboard kanban board
  - task lines with every marker and state
  - one note over 200 KB
- **`scripts/generate-vault.js --notes N --seed S --out DIR`:** deterministic, seeded output. The size and depth distribution is shaped by the B1 audit of MarkBrain (for example, the share of notes over 200 KB and the folder fan-out), so a generated vault at `N=7,500` resembles the real one without containing any of its content.

### A6. Profiler JSON export — *small feature, its own PR*

`summarize()` already builds the numbers. Add:
- a command that writes a snapshot JSON (timings, counters, plugin version, vault file count, timestamp) to a fixed path inside the plugin's folder, excluded from tagging;
- an option to write a snapshot automatically on unload.

This is a behaviour change, so it doesn't go in a refactor PR. The live harness (A7) and the A/B protocol (B2) both read this file.

### A7. Live-Obsidian harness (desktop, derived vault only)

Uses `obsidian-local-rest-api`, which is already enabled in MarkBrain, against a **derived copy** (B3) opened in desktop Obsidian.

1. The harness refuses to run if the target vault path resolves to the real MarkBrain path.
2. It reads the REST API bearer token from an environment variable, never from a file in the repo.
3. It enables profiling, runs the bulk-update command through the REST API's command endpoint, then fetches the profiler snapshot (A6) through the vault file endpoint.
4. **Turning the plugin off and on between runs** isn't something Obsidian exposes as a command. Options:
   - (a) a dev-only Quick PARA command that disables the plugin and reloads;
   - (b) edit the derived vault's `community-plugins.json` and restart Obsidian between runs;
   - (c) the Obsidian CLI, if the installed version supports it.

   → open question.
5. Each run records the derived-vault snapshot ID, Obsidian version, plugin list, and the snapshot JSON.

Mobile can't be driven this way; mobile uses B2's manual protocol.

### A8. Regression gates in CI

- **`build.yml`:** run `npm test` after `npm run build`.
- **Bundle-diff check for refactor-only PRs:** build at the merge-base and at HEAD, then diff `main.js`. Only module wrapper and ordering differences are allowed. The baseline is built in CI, not committed.
- **Release fix:** release builds should use `--production`. They currently ship unminified with an inline source map (`release.yml:26`). Changing what ships is itself a release-visible change, so it belongs in the 1.0.1 resubmission notes.
- **Guideline lint (to evaluate):** `eslint-plugin-obsidianmd` reportedly mirrors the rules the community-directory review bot enforces: no inline styles, sentence-case UI text, `setHeading()` in settings, `Vault.process` over `vault.modify`, `normalizePath` on user paths, no stray `console.log`. Before adopting it, check the maintainer, whether it supports plain CommonJS JavaScript without a TypeScript toolchain, and how its rules map to the published plugin guidelines. It's not verified yet, so there's no verdict here.
- **Limit:** Node tests don't exercise the mobile WebView. A7 and B2 cover real-app behaviour.

---

## Track B — Vault performance tooling (plugin-agnostic)

Works on any vault, not just MarkBrain.

### B1. Vault audit (read-only)

`vault-audit <vault> [--json out.json]`, dependency-free Node. It never writes to the vault and never reads plugin `data.json` contents.

- **Contents:** file counts and bytes by extension; notes vs attachments; the largest N notes and attachments; notes over 200 KB and over 1 MB.
- **Structure:** deepest paths, widest folders (children per folder), empty folders.
- **`.obsidian`:** sizes of `workspace.json` / `workspace-mobile.json`; per-plugin folder size and `data.json` **size**; theme and snippet counts; enabled plugin list.
- **Sync hygiene:** conflict files (` 2.md`, `(conflict)`, `.sync-conflict-`, `.icloud` placeholders).
- **Signals that tend to hurt mobile:**
  - kanban boards over a card or size threshold
  - count of ` ```tasks ` query blocks (each re-queries when rendered), and notes containing many of them
  - very long single lines (pasted or base64 content)
  - notes with large front matter
- **Out of reach for a file scan:** Omnisearch and some other plugins keep their index in IndexedDB on the device, not in the vault. The report says so rather than showing a misleading zero.

### B2. A/B protocol: is Quick PARA the cause?

1. **Baseline ladder**, on the same device and the same derived vault:
   - Restricted mode (no community plugins)
   - all plugins except Quick PARA
   - all plugins
   - then halve the plugin set to find the culprit if Quick PARA isn't it
2. **Metrics:**
   - cold start to layout ready
   - warm start
   - opening a large note (the top 3 from B1)
   - opening the Project Dashboard
   - typing latency in a large note

   Desktop measures these with a tiny separate timing plugin, plugin-agnostic, that writes JSON into the vault. Mobile uses that plugin's JSON output if it runs there, otherwise screen recordings timed frame by frame.
3. **Startup-write check** (cheapest and most decisive):
   1. Snapshot the mtime of every note in the derived vault.
   2. Launch Obsidian with Quick PARA on and wait 60 s.
   3. Diff the mtimes.

   Any rewritten notes directly confirm or rule out hypotheses 1 and 4, with no instrumentation at all.
4. **Discipline:** 5 runs per cell, report the median and spread; note whether sync is on or off; record the Obsidian version, device, and B1 audit hash.

### B3. Derive a test vault from the real vault

`vault-derive <source> <dest> [--include-attachments] [--snapshot-id]`

- Read-only on the source; refuses to write inside the source, or inside any iCloud or Obsidian Sync folder.
- Copies notes and `.obsidian` config.
- Excludes by default:
  - attachments (opt-in)
  - `.trash`, `.git`, workspace files and plugin caches
  - **plugin `data.json` files that hold credentials** (REST API, Readwise)
- Writes a manifest (source path, timestamp, file counts, content hash) so a snapshot can be named and reused as the stable baseline. B1 audit JSON is stored alongside it.

---

## 3. Proposed sequencing

Each step is its own PR, kept separate from the refactor PRs.

1. **Fix the `loadSettings` crash.** It stands alone and is urgent: new installs of v1.0.0 fail to load.
2. **Test scaffolding:** runner, `obsidian` stub, memory App, and plugin-instance characterisation tests for settings, tagging and tasks. *Suggest this lands before the C1 split, so the split is checked by tests as well as by the bundle diff.*
3. **B3 derive, B1 audit, and the B2.3 startup-write check.** These answer "is Quick PARA the cause?" early.
4. **A6 profiler JSON export** (feature).
5. **A5 fixture vault and generator; A4 integration tests.**
6. **A7 live harness; A8 CI gates.**

## 4. Open questions for Mark

1. Which mobile platform and device, and which Obsidian versions (mobile and desktop)?
2. How does MarkBrain sync: iCloud, Obsidian Sync, or something else?
3. Does the slowness track with Quick PARA being enabled? Have you tried it with the plugin off?
4. What does "slow" mean in practice: startup, opening notes, typing, search, or sync?
5. Is it OK to leave attachments (3,730 non-`.md` files) out of the test copy? B1 will show how much of the 954 MB they account for.
Provisional answers from the supervisor session to Q6–Q8 (Mark can override):

6. `node:test` or Vitest? → **`node:test`**, which avoids a Vite dependency in a plugin repo.
7. Where should the plugin-agnostic vault tools (Track B) live? → **This repo, under `scripts/vault-tools/`**, with no dependency on the plugin. Split them out if a second consumer appears.
8. How should the live harness toggle the plugin? → **Option (b): edit `community-plugins.json` and restart Obsidian between runs.** It matches real use and adds no dev-only code to the shipped bundle.
