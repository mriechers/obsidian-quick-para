# Quick PARA — decision sheet (2026-09-13)

Answer inline: put your call after each **→**. Items marked *recommended* are proposals from this session and the supervisor session, not decisions. Evidence: architecture report (local HTML), the vault read/write research (private; `planning/research/vault-read-write-contract.md` in obsidian-PARA-skills), `docs/testing-and-performance-design.md`.

> **Standing rule until A1–A3 are answered:** nothing gets deployed to MarkBrain. No `deploy.sh`, no manual copy of `main.js`. The vault runs a build whose source isn't in git, and deploying anything from `master` (including the crash fix) would silently remove `para_history` recording and the sidebar.

---

## Already decided (relayed from Mark via the supervisor session; correct me if wrong)

- **Agenda / Project Updates / kanban machinery is removed.** Agent-created artifacts are outside the plugin's scope. The `projectUpdates` settings group stays for one release as migration compatibility, then goes, along with its settings-tab section.
- **Direction:** the plugin preserves, streamlines and enforces the PARA Method in the vault, and offers hooks and a documented interface for agents doing maintenance. See `docs/agent-interface-design.md`.

---

## A. The build running in your vault (answer first)

Facts, verified:
- **The installed Quick PARA isn't built from this repo.** `.obsidian/plugins/quick-para/main.js` is 418,721 bytes, built 2026-04-28, manifest `1.0.0`. It isn't `master`, isn't tag `1.0.0`, and isn't `legacy/para-visualizer` (a separate plugin, id `para-visualizer`).
- **Its source exists only inside its own inline source map.** That covers `src/index.js` (2,839 lines vs 2,747 on `master`), `src/sidebar.js` (1,033 lines, not in git anywhere) and `src/performance-profiler.js`. A byte-identical backup is in `~/Developer/obsidian-quick-para-recovery/` (made 2026-09-01, with a README explaining why).
- **Differences from `master`:**
  - It writes `para_history`.
  - It adds a sidebar view: move-note buttons with a confirm that counts open tasks before archiving, plus a stats dashboard, activity heatmap, inbox health, stale projects, and note context with related notes.
  - It adds a ribbon icon, a "Toggle Quick PARA sidebar" command, and a `ConfirmModal` in place of `confirm()`.
  - Its settings labels have no emoji.

**Every difference between the installed `src/index.js` and `master`** (15 diff hunks, all read; `performance-profiler.js` is identical):

| # | Difference | Kind |
|---|---|---|
| 1 | Records `para_history` `{from, to, date, timestamp}` whenever the old `para` differs from the new one (no check for a real move, no dedup) | behaviour |
| 2 | Sidebar view (`src/sidebar.js`): move-note buttons (creates folders, moves the note through Obsidian, archive confirm that counts open tasks), stats dashboard, activity heatmap, inbox health, stale projects, note context and related notes | feature |
| 3 | Ribbon icon "Open Quick PARA" and command "Toggle Quick PARA sidebar"; sidebar leaves are closed on unload | feature |
| 4 | `ConfirmModal` replaces browser `confirm()` for "Cancel Archive Tasks" and "Reset to Defaults" | UI |
| 5 | The duplicate "Cancel Archive Tasks" button in Quick Actions is removed | UI |
| 6 | Emoji removed from setting names; "Issue B" jargon removed from the profiling description | text |
| 7 | `styles.css` is 15,823 B (sidebar styles) vs 1,297 B on `master` | styles |

**Same fresh-install crash.** Running this session's `loadSettings` tests against the installed source fails 4 of 6 with the same TypeError. The crash fix is needed on either baseline.

**A2. Preserve the deployed build in git. ✅ Done (2026-09-13).**
→ Mark: "the deployed plugin should be committed to that legacy branch for records purposes, we can examine what features it has that either need to be recreated or pruned."
- **Placement:** branch `legacy/deployed-2026-04-28`, commit `92fbd15`, **local only, not pushed**. It's an orphan branch of its own, not `legacy/para-visualizer`, which is a different plugin (id `para-visualizer`) with its own history.
- **Contents:**
  - decoded `src/index.js`, `src/sidebar.js`, `src/performance-profiler.js`
  - byte-identical `main.js`, `styles.css`, `manifest.json`
  - build config from `0b34b0e`
  - a README with sizes, sha256s, the difference list and the lineage table
  - `data.json` excluded
- **Reproducible:** `npm run build` from the branch byte-matches the installed `main.js` (sha256 `28fb2a25…f447ca`), so the decoded source is the complete source.
- **Push to origin?** → (awaiting Mark)

**A1. How does `master` get the behaviour you keep?**
- (a) **Restore from `legacy/deployed-2026-04-28`:** copy its `src/` and `styles.css` onto `master` as the new baseline, then prune what you drop (A3b, maybe B1) in separate, labelled PRs.
- (b) **Spec only:** keep `master` and recreate just the kept behaviour, reading the legacy branch as the reference.

Restoring and then pruning is less work if you keep most of the April additions. Recreating is less churn if you keep only a couple (e.g. move note + `para_history`).

Either way: the crash fix is rebased onto whatever `master` becomes, and every later PR (guideline compliance, Agenda deletion, the `index.js` split) starts from it. **Neither lifts the no-deploy rule.** Deployment waits until `master` has the crash fix and the kept behaviour.

→ ~~(a) Restore from `legacy/deployed-2026-04-28`, then prune in separate PRs.~~ First answer, superseded after A3a/A3b dropped the whole sidebar.
→ **(b) Spec only: `master` stays the baseline.** Decided by Mark, 2026-09-13.
- `ConfirmModal`, the duplicate-button removal and the emoji-free labels fold into the guideline-compliance PR.
- `para_history` becomes its own behaviour PR if B1 keeps it.
- The crash fix needs no rebase.
- No-deploy lifts once `master` has the crash fix and the B1 outcome.
- `legacy/deployed-2026-04-28` is the reference.

**A2b. Confirm the no-deploy rule** stays until `master` reproduces the behaviours you keep (at least `para_history` and the sidebar, if kept).

→

**Where the sidebar came from** (verified against `origin/legacy/para-visualizer`):

| Sidebar part | Lineage |
|---|---|
| Activity heatmap, stats dashboard, note context | **Ported from the old para-visualizer's ideas, not its code.** The legacy README lists all three. The legacy bundle has its own `renderHeatmap`/`renderStats`/`renderNoteContext`, but only 16 of 482 non-trivial sidebar lines match it verbatim. |
| `para_history` write | Added to feed the visualizer's **PARA History** view, which the legacy README says "the Quick PARA plugin records". |
| Move note + archive confirm (counts open tasks), inbox health, stale projects | **Original to the April build.** No legacy counterpart. |

**A3. Sidebar: split along that line.**
- **A3a. Maintenance parts** (move note, archive confirm, inbox health, stale projects): keep (*recommended*) as the human face of the maintenance hooks in `docs/agent-interface-design.md`, one shared code path.
- **A3b. Visualization parts** (heatmap, stats dashboard, note context): drop (*recommended*). They're view-style artifacts outside the new scope, and the legacy branch preserves the concept.

→ A3a: **Drop from the plugin; keep as prior art.** Decided by Mark, 2026-09-13. The code stays preserved on `legacy/deployed-2026-04-28` (`src/sidebar.js`: `renderMoveSection`/`moveNoteTo`/`executeMove`, `ArchiveMoveConfirmModal`, `renderInboxHealth`, `renderStaleProjects`). The problems these parts try to solve (moving notes between PARA locations safely, Inbox triage pressure, noticing stale Projects) need a separate grilling/wayfinding pass before anything is rebuilt. Known flaws to carry into that pass:
- The archive confirm promises task cancellation that never happens.
- Stale projects relies on modified time, which the plugin's own writes reset.
- Inbox age uses `created`, not arrival in the Inbox.
- The 7-day and 30-day thresholds are hardcoded.
→ A3b: **Drop from the plugin; keep as prior art.** Decided by Mark, 2026-09-13: "neat, but didn't find myself using much." The code stays preserved on `legacy/deployed-2026-04-28` (`src/sidebar.js`: `renderActivityHeatmap`, `renderStatsDashboard`, `renderNoteContext`, `computeRelatedNotes`; sidebar styles in `styles.css`), alongside the original concept on `legacy/para-visualizer`.

**Consequence of A3a + A3b:** the whole sidebar goes, including the ribbon icon, the `toggle-sidebar` command and the sidebar CSS. What's left of the April build: `para_history` (B1), `ConfirmModal` replacing `confirm()`, removal of the duplicate Quick Actions button, and labels without emoji. **A1 needs revisiting in light of this.**

---

## B. Features that exist only in unshipped code

**B1. `para_history`.** Keep (*recommended*), but record only real folder moves, deduplicated. Today every create or startup pass that fixes a wrong `para` logs a fake move: 67/67 September clippings show `inbox → areas`.

**Why keep it:** it was created to feed the visualizer's history view, which A3b would drop. It only stays justified by a **maintenance use**: stale-project and triage hooks and skills reading when a note last moved, and how long it sat in each PARA location. If no such use is wanted, drop it along with the visualizations.

Clean up the existing noisy entries too?

**Vault profile (2026-09-13, read-only):**
- 2,691 of 7,232 notes carry `para_history`, with 4,617 entries.
- 1,965 of those entries are dated 2026-09-01.
- Top transitions: `areas → resources` 2,154, `inbox → areas` 1,813.
- 201 immediate reversals (A→B then B→A); 1 consecutive duplicate.

→ **Keep, and harden it into reliable metadata.** Decided by Mark, 2026-09-13: record real moves only, deduplicated, no fabricated entries from create or startup passes. "Visualizing it is neat but it's probably even more useful to help chart signals of how long certain tasks get deferred." Its main purpose is **deferral signals**.
→ **"Deferral" means note-level deferral** (decided by Mark, 2026-09-14): how long a note stays in one PARA location before moving on. Examples: an Inbox item waiting to be filed, an Area that never becomes a Project, a Project that goes quiet before archiving. Hardened `para_history` is the data source.
- **Task-level deferral** (how often and how long a Task gets pushed back) is **not** this plugin's concern. Nothing in the vault records reschedules; it belongs with task-triage or the Tasks tooling. Logged for the wayfinding pass.
**Real vs invented entries (2026-09-14, read-only; 37 listed files had moved and were skipped):**
- **2026-09-01 spike = a real bulk move.** 1,944 `areas → resources` entries, all on notes now in `3 - RESOURCES/INTERNET CLIPPINGS`, meaning the clippings folder moved from Areas to Resources.
- **`inbox → areas` is almost all invented.** 1,793 of 1,812 are on crows-nest captures (`capture-method`/`source` frontmatter), which crows-nest writes with `para: inbox` straight into the clippings folder; they were never in the Inbox. 973 of those are dated the day the note was created. The rest likely come from later create or startup passes.
- **Reversals:** 54 same-day, 134 within 1–7 days, 9 later.

→ Cleanup of existing entries: **(a) Remove only the invented entries.** Decided by Mark, 2026-09-14.
- **Remove:** the `inbox → areas` entries on crows-nest captures (~1,793). Keep everything else: the 2026-09-01 bulk move and all reversals.
- **How:** a one-off, preview-first script writing through `processFrontMatter`.
- **When:** after the hardened plugin stops creating new invented entries, and at a quiet time (the vault was changing during the scans), with a fresh scan first.

**B2. Auto-cancel open tasks when a note moves into the Archive.** Your settings have it on, but neither build ever runs it.

**Archive state (2026-09-14):** 1,060 open tasks across 118 notes (1,049 of them under `4 - ARCHIVE/2026/`), alongside 3,168 already cancelled and 2,382 done.

→ **(b) Explicit only, for now.** Decided by Mark, 2026-09-14.
- Remove the inert `autoCancelOnArchive` / `showCancellationNotices` settings.
- Keep the existing commands: preview, cancel all open Archive tasks, cancel tasks in the current file. They can clear the 1,060 backlog.
- Automatic cancelling returns only as part of a future **Move note hook**, designed in the wayfinding pass, covering sync races and moves made outside Obsidian (which arrive as create, not rename). Direction of travel is (c): the same preview/cancel path exposed as an agent hook for monthly triage.
- Keeps G10 absolute: no note-body writes from vault events.
- **Open risk to check before any bulk cancel:** if task state syncs back to AirTable/GitHub via task-triage, cancellation may propagate. Preview every time.

**B3. Removing location tags on archive** (`project`, `area`, …). Keep (*recommended*). Shipped code instead strips a `resources` tag from *every* note. Should that stay?

→

**B4. Resource Index `.base` deployment.** Drop (*recommended*: it's an agent/view artifact, out of scope). Also retire `planning/RESOURCE_INDEX_BASE.md` and the README claim.

→

**B5. Template backup before overwrite.** Drop (*recommended*). Remove the dead setting and the README claim.

→

**B6. Stop deploying the Project Dashboard kanban template?** *Recommended* yes. The para-kanban skill and you own that board, not the plugin. Your existing board is never touched.

→

---

## C. Behaviour questions (plugin-side)

**C1. Startup retagging.** The plugin likely rewrites every note whose `para` doesn't match its folder on every launch. Replace it with no startup pass plus an explicit, preview-first "reconcile" command? (*recommended*)

→

**C2. Clear `archived` (or add an `unarchived` date) when a note leaves the Archive?**

→

**C3. Year folders under the Archive.** Stop making them tags (*recommended*: numeric tags aren't valid tags). Remove the `"2026"` tag from the 455 existing notes?

→

**C4. Template exclusion.** Treat any folder whose name starts with `TEMPLATES` (e.g. `TEMPLATES - ARCHIVED`) as templates? (*recommended*)

→

**C5. Summaries.** Should the agent contract name one summary key (`summary` *or* `description`)? The plugin wouldn't write it.

→

**C6. Glossary wording.** "Context tag" for the tags a note keeps from its subfolders (instead of subfolder tag or breadcrumb tag)?

→

---

## D. Vault-side items (your list, not plugin issues)

- `3 - RESOURCES/TEMPLATES/inbox-template.md` carries `para: archive` and `archived: 2026-09-01`. That leaks into Inbox notes created in the app.
- **crows-nest:**
  - It writes `para: inbox` into `2 - AREAS/INTERNET CLIPPINGS`.
  - `sync_clippings.py` damages nested frontmatter (`para_history`).
  - `obsidian_scanner` walks the whole vault, including `.obsidian`, templates and conflict copies, and overwrites on name collisions.
- **obsidian-PARA-skills `VAULT-CONFIG.md` drift:**
  - one Templater folder rule, not eleven
  - templates are now archived
  - the journal has no `SECTION` markers or `generated_sections`
  - the dashboard lane is `HOLD`, not `NOPE`
  - the installed `second-brain` plugin is a third-party knowledge compiler
  - the skills contradict each other on folder vs `para` as ground truth
- The second views in `PROJECT INDEX.base` and `ARCHIVE INDEX.base` filter `para == "areas"` (likely copy-paste).

---

## E. Draft issues for this repo (filed only on your OK)

1. Plugin fails to load on fresh install (`loadSettings` TypeError). Fix ready in `fix/loadsettings-crash`.
2. `profiler.isEnabled()` doesn't exist, so every tag write logs an error.
3. Auto-cancel-on-archive setting is inert (→ B2).
4. Event handlers aren't gated on `onLayoutReady`, so there's a startup retag storm (→ C1).
5. Template exclusion misses `TEMPLATES - …` folders (→ C4).
6. Numeric year folders become invalid tags (→ C3).
7. `deploy.sh` can overwrite a newer installed build: it always needs to build, check a clean tree, refuse to downgrade, and stamp what it deployed.
8. Release builds ship unminified with an inline source map (`--production`).
9. Community-directory guideline compliance for the 1.0.1 resubmission (inline styles, sentence case, `setHeading`, `Vault.process`, `normalizePath`, console logging).
10. Delete the agenda / Project Updates machinery (decided).

→ File all / file some (list numbers) / don't file:

---

## F. Performance and testing (from the design doc)

**F1. Mobile:** which platform and device, and which Obsidian versions?

→

**F2. Sync:** how does MarkBrain sync (iCloud, Obsidian Sync, Syncthing, other)?

→ **Answered by measurement (2026-09-15), no decision needed: Syncthing.** Folder `markbrain`, `type="sendreceive"`, `fsWatcherEnabled="true"`, rescan 3600s. **File versioning is off** (empty `<versioning>` block), so deletions propagate to every device with nothing archived. The iCloud Obsidian folder holds 0 notes. Consequences: any plugin write that touches many notes becomes a sync burst on every device (the startup-retag hypothesis in C1), and the derived test vault must live outside the synced folder.

**F3. With Quick PARA off, does the slowness go away?**

→

**F4. What does "slow" mean for you:** startup, opening notes, typing, search, or sync?

→

**F5. OK to leave attachments out of the derived test vault?**

→
