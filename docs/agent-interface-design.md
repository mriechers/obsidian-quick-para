# Agent interface surface — design proposal

**Status:** proposal, doc only; reviewed by the supervisor session (notes folded in) · **Date:** 2026-09-13
**Depends on:** decision sheet A1–A3, B1–B3, C1–C5
**Evidence:** the vault read/write research (private; `planning/research/vault-read-write-contract.md` in obsidian-PARA-skills) (writers, readers, ownership, collisions, candidate clauses C1–C19)
**Vocabulary:** [CONTEXT.md](../CONTEXT.md) for the domain · the architecture review for module/interface/seam/adapter

## Scope

From Mark's direction (relayed 2026-09-13):

- **In scope:** preserving, streamlining and **enforcing** the PARA Method in the vault; **hooks** that make agent-assisted maintenance of the method easy (a monthly triage of Projects, Areas and Resources should be simple to build); a **well-documented, versioned interface** that agents read safely, dovetailing with obsidian-PARA-skills.
- **Out of scope:** agent-created artifacts (agendas, briefings, index bases, summaries, clippings). The plugin never writes them. Where they need PARA facts, the contract gives them.

## Principles

1. **One owner per fact.** Every frontmatter key and folder convention has exactly one owner, and the owner is written down.
2. **Enforce PARA; don't produce content.** The plugin writes PARA state (location, context tags, dates, history). It never writes note bodies from vault events.
3. **Everything agents rely on is versioned.** A contract version number changes when a guarantee changes.
4. **Hooks preview first and are idempotent.** Running one twice changes nothing the second time. Every hook that writes has a preview that writes nothing to notes.
5. **One code path for people and agents.** The sidebar and the hooks call the same maintenance functions, each with preview and apply modes. This is the note-relocation seam from the architecture review (card 03), designed once.
6. **Never expose `data.json`.** Plugin settings can sit next to credentials from other plugins' data. Agents read a descriptor the plugin publishes, not settings files.
7. **No hardcoded folder names on either side.** Folder names are configuration. Agents learn them from the descriptor.
8. **Don't create sync churn.** The plugin writes a vault file only when its content actually changes.

---

## 1. The contract: what Quick PARA guarantees

Canonical home: `docs/agent-interface.md` (to be written once the decision sheet is answered), versioned as `contract: 1`. `CONTEXT.md` keeps only the vocabulary, since the glossary format forbids implementation detail.

Draft clauses, built from the research's candidates. **Observed** means true in shipped code today. **Proposed** means it needs a code change. **Decision** means it waits on the sheet.

| # | Guarantee | State |
|---|---|---|
| G1 | A note's PARA location is the configured PARA folder its path starts with, matched case-insensitively. Notes outside every PARA folder have no PARA location. | observed |
| G2 | **The folder decides; `para` mirrors it.** The PARA property (`para`) records the note's PARA location (`inbox`, `projects`, `areas`, `resources`, `archive`). Writers may set it and should set it to match the folder; when it disagrees, the folder wins. Editing `para` is never a move. | decided 2026-12-22 (#21/#23, answers obsidian-PARA-skills#10) |
| G3 | `tags` starts with `all`. Context tags from subfolders are kept when a note moves. | observed |
| G4 | Folders whose names would make invalid tags (numeric year folders) produce no context tag. | decision C3 |
| G5 | `created` belongs to the writer; the plugin fills it only when missing. **Before contract v1:** pin the format (ISO date) and the timezone (local or UTC). Today the plugin fills UTC while Templater writes local time. | observed / **must decide** |
| G6 | `archived` is stamped the first time a note is seen in the Archive. What happens when it leaves the Archive is open. | observed / decision C2 |
| G7 | `para_history` is append-only and records **real folder moves only**, deduplicated, as `{from, to, date}`. **Two writers, one format:** Quick PARA writes it for in-Obsidian renames and for moves through its own command or hook; a skill writes it for moves it applies through a bulk PR (listed in the manifest). The plugin **never infers a move** from a `para` vs folder mismatch. | decision B1; writers decided 2026-12-22 (the installed build writes it on any mismatch; `master` writes it on in-Obsidian renames only, via `planParaHistory`) |
| G8 | Open tasks (`[ ]` → `[-]`) are cancelled **only when a note is archived through the Move note command or hook** (with the setting on). Raw renames, filesystem moves and bulk PR moves never cancel tasks. | decision B2; low priority since 2026-12-22 (tasks matter less in Mark's workflow) |
| G9 | Notes in any `TEMPLATES…` folder are never given PARA state. | observed for `/TEMPLATES/`; decision C4 for variants |
| G10 | Note bodies change only through an explicit hook or command, **never from vault events** (create, rename, modify). | observed once the agenda code is removed; G8 is worded to keep this absolute |
| G11 | Every key outside the plugin's set is owned by its writer and never touched by the plugin. | observed |
| G13 | **Moves.** The plugin moves notes only through its Move note command (people) and Move note hook (agents). The hook takes **one note per call**, is preview-first, and refuses batches. Any multi-note move goes through the reviewed git-branch PR path (manifest, vault PR check, `git revert`). | decided 2026-12-22 (#23) |
| G14 | **Event writes only on diff.** On rename and create events the plugin may update its own keys, but writes only when a value actually differs. A note whose plugin-owned keys already match its folder is not written. | decided 2026-12-22; needs a code change (today every event rewrites frontmatter) |
| G15 | **Hand edits are reported, not reverted.** The plugin doesn't react to modify events on `para`. A `para` that disagrees with its folder shows up in the reconcile preview; reconcile resets it to the folder's value and writes no `para_history` entry. | decided 2026-12-22 (step 2 of obsidian-PARA-skills#10) |
| G12 | The plugin doesn't process files at startup. Reconciliation runs only through the reconcile hook. | decision C1 (today: likely a startup storm) |

**Writer obligations (for agents and services):**
- Set `para` to match the destination folder, or leave it unset.
- **Bulk moves (PR path):** pre-write every plugin-owned key (`para`, `tags` with `all` first and context tags, `archived` when entering the Archive, `created` if missing, and the `para_history` entry) so the plugin's post-merge writes are no-ops (G14). Verified by the #37 bulk-merge test.
- Keep keys you don't own when rewriting a note. Whole-file `PUT` and flat YAML parsers must carry nested keys through unchanged.
- Move a single note through the Move note hook (or at least through Obsidian). Move many notes only through the reviewed git-branch PR path (G13).
- Read folder names from the descriptor.

## 2. The descriptor: machine-readable facts in the vault

A small file the plugin owns. Agents read it before acting.

```json
{
  "contract": 1,
  "plugin": { "id": "quick-para", "version": "1.0.1" },
  "paraFolders": { "inbox": "0 - INBOX", "projects": "1 - PROJECTS", "areas": "2 - AREAS", "resources": "3 - RESOURCES", "archive": "4 - ARCHIVE" },
  "matching": { "caseInsensitive": true, "templateFolderPrefix": "TEMPLATES" },
  "properties": { "location": "para", "history": "para_history", "archivedDate": "archived", "createdDate": "created" },
  "tags": { "first": "all", "contextTags": true, "numericFolderTags": false },
  "archive": { "autoCancelTasks": true, "autoCancelTrigger": "move-hook-or-sidebar" },
  "updated": "2026-09-13T17:02:00Z"
}
```

- **Write only on change.** On load and on settings change, compute the descriptor and compare it with what's on disk. Write only if something differs, and bump `updated` only in that case. Launching Obsidian on any device must not touch the file.
- **Location.** Either a visible note at the vault root, named so it sorts last (e.g. `zz Quick PARA descriptor.md`, facts in a JSON code block or frontmatter), or a hidden JSON path. Whichever is chosen, exclude it from tagging by an **exact fixed path**, never a substring match. *Leaning:* the visible note, readable by every transport. Check how the REST API serves hidden paths if the hidden option is revisited.
- **Scope:** only facts agents need. Never secrets, never raw settings.

## 3. Hooks: maintenance operations for agents and people

**Transport — revised 2026-10-14 after verification ([research](https://github.com/mriechers/obsidian-quick-para/issues/29)); the choice itself is a decision ticket:**

1. **MCP tools** (`addMcpTool`), the likely primary. Available on the installed host at extension API **v2**, and the host already runs an MCP server at `/mcp/` that Claude Code connects to. Tools take **zod-validated named arguments** — the thing Obsidian commands cannot do, and the reason the request/report workaround below is no longer needed — and carry `annotations` (`readOnlyHint`, `idempotentHint`, `destructiveHint`) that express the preview-first contract *in the protocol* rather than in prose.
2. **HTTP routes** (`addRoute`), secondary, over the same functions, so a plain shell script can call a hook with no agent in the loop. `getAPI(app, manifest, 2)` → `addRoute(path)` returns an Express 4 `IRoute`; handlers get Express `Request`/`Response` with the body already parsed, and respond via `res.json()`. **Auth is inherited structurally** — the extension router mounts after the host's auth middleware, so unauthenticated requests never reach our handler. A missing host returns `undefined` from `getAPI`, which is a safe no-op.
3. **Obsidian URI protocol handler** — **ruled out for these hooks.** The handler's return value is discarded, so there is no response channel, and preview-first hooks exist to return the preview. Viable only for fire-and-forget mutations. Its mobile support is also unestablished.

**Constraints that shape the implementation:**

- **Re-registration is mandatory.** On host reload, routes silently 404 unless re-registered on the `obsidian-local-rest-api:loaded` event. Registration is idempotent per plugin id, so call `unregister()` first or routes duplicate and MCP tool names collide.
- **Target v2.** The installed host is at extension API v2; upstream is at v4. Nothing we need lives above v2. Read `api.apiVersion` at runtime — npm publishing lags the plugin, and no published package matches the installed 5.0.3.
- **Neither transport exists on mobile.** The host is `isDesktopOnly: true`. Quick PARA can stay mobile-capable as long as the integration no-ops when `getAPI` returns `undefined`, but hooks are a desktop capability.
- **macOS App Nap** can make the API unresponsive while Obsidian is backgrounded — exactly the agent-calling-into-a-background-vault case. The documented workaround is community-contributed and unverified.

**All three transports and the sidebar call the same functions** (principle 5).

Candidate hooks, all preview-first:

| Hook | Preview output | Apply effect |
|---|---|---|
| **Reconcile PARA state** | notes whose PARA property, context tags, or dates disagree with the contract | fixes those keys only (never history for non-moves) |
| **List notes missing PARA state** | notes in PARA folders with no PARA property | same as reconcile, limited to those notes |
| **Move note** (`note`, `to` location, optional subfolder; **one note per call**, G13) | destination path, open tasks that would be cancelled | moves through Obsidian, stamps history and dates, cancels tasks if enabled (G8) |
| **Stale Projects** | Projects with no edits in N days, no open tasks, no recent inbound links (criteria are an open question) | read-only |
| **Areas audit** | Areas with open tasks (candidates to promote to Projects) and Areas with no activity | read-only |
| **Inbox aging** | Inbox notes older than N days | read-only |
| **Archive year sort** | notes at the top level of the Archive that would move into year folders | moves through Obsidian, links preserved |

The installed build's sidebar already has Stale Projects, inbox health and move-note logic. If decision A3 keeps the sidebar, those become the first functions pulled behind the shared hook module. Read-only hooks are pure queries over the metadata cache, so they're the first ones to build and test (the in-memory adapter from the testing design covers them).

## 4. Dovetailing with obsidian-PARA-skills

Repo: `~/Developer/personal/obsidian-PARA-skills` (`09aba7b`). Skills: para-vault, para-rest-api, para-tasks, para-kanban, para-daily-journal, plus the upstream Obsidian skills.

**How the skills would use this surface**
- para-vault reads the descriptor for folder names and cites the contract instead of restating it, which settles its folder-vs-`para` ground-truth contradiction in one place (G1 + G2: the folder decides, `para` mirrors it; decided 2026-12-22).
- para-rest-api documents the Quick PARA routes and the "carry nested keys through" rule for `PUT`.
- para-tasks cites G8 for `[-]` on archive through the move hook.
- para-kanban and para-daily-journal have no plugin dependency after the agenda removal. Their notes claiming the plugin writes to the dashboard should go.

**Update backlog for the skill suite** (from the research, sections 1 and 8). To be filed as issues in obsidian-PARA-skills **only with Mark's OK**:
1. Fix the ground-truth contradiction: `README.md:70`, `FRONTMATTER.md:8` and `VAULT-CONFIG.md:265` vs `para-vault/SKILL.md:3,14`.
2. VAULT-CONFIG: one Templater folder rule, not eleven; templates now archived.
3. VAULT-CONFIG: the journal has no `SECTION` markers or `generated_sections`. Either the briefing engine is retired or the markers need an owner.
4. VAULT-CONFIG: the dashboard lane is `HOLD`, not `NOPE`.
5. VAULT-CONFIG: the installed `second-brain` plugin is a third-party knowledge compiler, not the briefing trigger.
6. `para_history` is described as plugin-written, which is only true of the unrecorded build (→ decision A1/B1).
7. FRONTMATTER shows the retired `intake` key.
8. `ENDPOINTS.md:30-33` names vault-courier and `/add-to-inbox` as `PUT` users. Neither uses `PUT`.
9. para-kanban says Quick PARA pushes project updates into the board. It doesn't, and the code that could will be removed.

**Example skill: monthly PARA triage** (`skills/para-triage/` in obsidian-PARA-skills)

Built only against the contract, the descriptor and the hooks:
1. Read the descriptor and check `contract` is a supported version.
2. Run the read-only hooks: Stale Projects, Areas audit, Inbox aging, missing PARA state.
3. For each category, apply the questions in `docs/para-method.md`:
   - **Projects:** active, done, merge, or archive?
   - **Areas:** promote, keep, merge, or archive?
   - **Resources:** trim, combine, link, or archive?
   - **Inbox:** file each item.
4. Present one proposal list and wait for the user's confirmation per item.
5. Apply confirmed moves through the Move note hook, then run Reconcile in preview to verify nothing is left.
6. Report what changed. The skill writes no notes of its own beyond what the user asks for.

## 5. Sequencing

1. Answer the decision sheet (A1–A3 first).
2. Pin G5 (created format and timezone), then write `docs/agent-interface.md` (contract v1, observed clauses only) and update the para-vault skill to cite it.
3. Plugin: shared hook module (the note-relocation seam) → descriptor (write-on-change) → read-only hooks over REST routes → reconcile → move note → protocol-handler fallback. Each ships with tests at the hook module's interface.
4. Skills: the backlog items above, then para-triage.

## 6. Open questions

1. Descriptor location: a visible root note that sorts last, or hidden JSON?
2. REST route details: handler signature, auth, and behaviour when the REST API plugin is off.
3. Stale Project criteria: days since edit, open tasks, inbound links, or some combination?
4. ~~Should hooks also be exposed to people through the sidebar?~~ **Answered: yes.** One code path, preview and apply modes (principle 5).
5. Does the contract version live in the skill suite's plugin manifest as a compatibility range?
6. G5: `created` as ISO date in local time or UTC?
