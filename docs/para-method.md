# The PARA Method in Quick PARA

Reference for anyone — human or agent — working on this plugin. Captured on 2026-09-13 from two notes in Mark's vault (`3 - RESOURCES/PARA METHOD/`): **PARA Method Overview** and **PARA and the second brain data model for projects, tasks and comms**. The vault notes remain the living source; update this copy when they change.

Canonical vocabulary lives in [CONTEXT.md](../CONTEXT.md). This document is the longer explanation behind those terms.

## What PARA is

PARA is an organisational system created by Tiago Forte that divides all information into four categories based on **actionability** and **time horizon**, with an Inbox as a staging area.

- Original article: https://fortelabs.com/blog/para/
- *Building a Second Brain* (book): https://www.buildingasecondbrain.com/

## The Vault and Second Brain

- **The Vault** is where the human takes notes, consumes knowledge, plans, and works.
- **Second Brain** is where agents collect context from outside systems, triage it according to rulesets and best judgement, and push that context into related content within the Vault.

Together they share three kinds of data:

- **Projects** — notes that capture everything related to an ongoing project or assignment, including notes and resources elsewhere in the Vault attached by wikilink. They live in `1 - PROJECTS`. Outside systems (AirTable and GitHub in particular) can spawn project notes, but **Obsidian is the source of truth for all projects**; a project elsewhere must be linked to one in the Vault to count as a priority.
- **Tasks** — smaller assignments or routine jobs within a project, with a clear completion state. Some are jotted in Obsidian and only need to land in the right project note by wikilink. Most flow from other systems: AirTable assignments, content-calendar scheduling, open GitHub PRs and issues. They are gathered by task-triage and appended to project notes. Tasks that can't be matched to a project are discussed with the user and held in a triage category in task-triage. Tasks are stored in a database outside the Vault and attached to project notes through frontmatter set during weekly project triage. **Archived projects should have their tasks auto-cancelled.** Completion syncs both ways: done in the Vault → marked done at the origin; done at the origin → marked done in task-triage and the Vault.
- **Comms** — messages from colleagues and collaborators about a project. They sometimes contain tasks but **are a separate data type**, because judging their end state takes more discernment. Email is the main source today; Slack may follow. Comms are appended to both Projects and Areas, by direct relevance and by relevance inferred through the vector database.

## The Inbox and the four categories

### Inbox — `0 - INBOX`

A staging area: capture quickly without deciding where something belongs, process regularly (daily or weekly), and move each item to its PARA category once you know what it is.

**Agents:** if unsure where something should land, put it here. Material relevant only for reference during a given week fits well, since daily notes and briefings land here.

### Projects — `1 - PROJECTS`

Short-term efforts with a specific goal and deadline: a clear end state or deliverable, time-bound, multiple steps, active work in progress. *Examples: plan a Q4 marketing campaign, write an annual report, organise a team offsite.*

**Agents:** **this is the Rosetta stone.** Projects are the scaffolding that links everything else. Agents help combine and sort projects for relevance once a week; on an ongoing basis Second Brain annotates project notes with tasks and comms.

### Areas — `2 - AREAS`

Ongoing responsibilities that need regular attention but have no end date: standards to maintain rather than goals to achieve. *Examples: health and fitness, professional development, team management, financial planning.*

**Agents:** things that haven't come together as a project with defined tasks. A good Area has related, ongoing comms but few or no active tasks. Audit Areas weekly: promote to Project, keep, combine with another Area, or archive.

### Resources — `3 - RESOURCES`

Reference material kept for future use: not currently actionable, valuable for reference or inspiration, organised by topic. *Examples: research articles, templates, how-to guides, documentation, learning materials.* Templates live in a `TEMPLATES/` subfolder.

**Agents:** treat Resources as a canonical source of knowledge. Everything here should relate at least loosely to Projects or Areas, but nothing here has action items. Help prune outdated material and combine notes, using wikilinks liberally so older material can be archived while staying linked from what's current. Add summaries to each resource's frontmatter.

### Archive — `4 - ARCHIVE`

Completed projects and inactive items from any other category: kept for history, out of sight but retrievable.

**Agents:** treat it as history and a place to stash what's no longer relevant to active work. **Nothing is deleted, only archived** (the one exception is duplicated content). Don't recommend pulling things out of the Archive unless asked, but keep track of what's there to use as context when synthesising topics. Archived material should be sorted into year folders. Embedded media also lands here by default so it doesn't clutter the structure. As the Archive grows, an archive scheme that doesn't break links in active notes will be needed.

## Weekly agent housekeeping

Skills built on the vault's Vault Hygiene Ruleset help condense and triage each category weekly:

- **Projects** — assess what's active, what isn't, what's newly become a project, and what should be combined or archived. Tasks, comms, and activity in Obsidian are the signals of relevance.
- **Areas** — the same, with a looser filter: an Area can stay if it's still relevant or interesting, even with no tasks or comms.
- **Resources** — digest, trim, and combine. Suggest wikilinks between topics, and suggest archiving notes that are old or no longer relevant to active Projects or Areas.
- **Archive** — nothing goes away forever. Sort into year folders; keep tabs on contents for context.

## What Quick PARA is responsible for

Per the source notes, the plugin's part in the method is:

- Maintain the **PARA property** on every note, reflecting its PARA location (`inbox`, `projects`, `areas`, `resources`, `archive`).
- Turn subfolder names into **context tags** that persist when a note moves.
- Stamp an **archived date** when a note moves into the Archive.
- Leave **templates** in `TEMPLATES/` untouched.
- Provide the **Project Dashboard** kanban board in the Inbox.

> **Drift to be aware of (2026-09-13):** the source notes also mention "Project Updates" status reports created in the Inbox. That feature was removed from the plugin (commit 46d76af). Auto-cancelling tasks on archive is described as intended behaviour, but the shipped plugin does not do it yet: the setting exists and has no effect. See the architecture review and the feature audit before relying on either.
