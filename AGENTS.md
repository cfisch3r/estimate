# AGENTS.md

Instructions for any AI coding agent working in this repository.

## Project context

EstiMate is a live three-point estimation tool for dev teams. [`docs/README.md`](docs/README.md)
indexes every doc: the domain and technical models (see
[Concept docs](#concept-docs-domain-vs-technical) for the split), the shared glossary and the
design references. Before making non-trivial changes, read the docs the change touches. A few
must be read first:

- **Where code belongs**<br>
  Start with `docs/technical/architecture.md`. In reviews, cite the rules in
  `docs/technical/architecture-rules.md` and the categories in
  `docs/technical/pr-review-catalogue.md` (`wire-contract`, `domain-math`) by name.
- **Moving non-UI code**<br>
  Read ADR-009 (`docs/technical/adr/009-architecture-style-fsd-vs-hexagonal-core.md`)
  before proposing structural moves of non-UI code: it governs where non-UI code goes.
  ADR-004 and ADR-005 describe the pre-extraction layout (stores and use cases are now in
  `src/application`).
- **FSD boundaries**<br>
  `steiger.config.ts` is the enforcement source of truth for layer/slice/public-API
  boundaries; the `react-webapp-architecture` plugin's code-placement skill has the
  day-to-day "which layer, then which slice does new code belong in" guidance.
- **Live-session reliability**<br>
  Read ADR-003 (`docs/technical/adr/003-session-reliability-model.md`) before working on
  reconnect, snapshots, submission acknowledgement and retry, client identity, link state,
  a participant who never reaches the facilitator, or keeping estimate values away from
  participants before the reveal. It is the design anchor for that work; its Implementation
  line tracks which elements have landed.
- **New `.feature` files**<br>
  Every new `.feature` file needs a link from the doc rule it checks: the docs site's build
  refuses a spec no doc links to (ADR-012).
- **Vocabulary**<br>
  Use the terms in `docs/glossary.md` and add new ones there.
- **Design handoffs**<br>
  `design_handoffs/epic-0010-screen-design-review/` **supersedes the entry flow** of the
  original `design_handoff_estimate_app/` (mode-selection screen + unified Workspace) and is
  the source of truth for the participant estimating and facilitator reveal flows. Every
  handoff is a design reference, not production code to copy directly; `docs/README.md` lists
  them all with their fidelity. Before building from one, read its README's Fidelity section
  and any known implementation deviations.

## Picking the next task

Solid boxes are always done; dashed boxes are optional steps, offered every time. Edge
numbers give the order; a declined optional step is passed straight through.

```mermaid
flowchart LR
  name["Developer names<br/>the issue"] -->|1| fetch["Fetch it,<br/>summarise, stop"]
  fetch -->|2| go["Explicit<br/>go-ahead"]
  go -->|3| design["Implementation<br/>design artifact"]
  design -->|4| branch["Branch"]
  branch -->|5| spec["Failing spec,<br/>tagged @fail"]
  spec -->|6| plan["Plan and<br/>implement"]
  plan -->|7| pr["Collaboration<br/>workflow"]
  classDef step fill:#dfe7f5,stroke:#4a5a7a,color:#14171f
  classDef skipped fill:transparent,stroke-dasharray:2 2,color:gray
  class name,fetch,go,branch,plan,pr step
  class design,spec skipped
```

The Developer names the next issue directly — there is no automated backlog-walking. Don't
assume any of the following when reasoning about priority:

- **Roadmap board**<br>
  The **EstiMate Roadmap** GitHub Project board is being retired.
- **Milestones**<br>
  Retired: the closed `M0`–`M3` remain only as historical record.
- **Epic labels**<br>
  Whether `epic`-labeled issues keep being used at all is undecided.
- **No issue number given**<br>
  Asked to start "the next issue" or "the next task" without a number, ask the Developer
  which one — never guess from issue order, labels, or the board.

When told to start an issue, **fetch it and stop**: summarise the issue body, flag
ambiguities, superseding design handoffs, and scope questions, then wait for an explicit
go-ahead. Do not move to an implementation design artifact, a screen design, a spec, a
plan, a todo list, a branch, or edits until then.

Once the go-ahead is given, two further steps are each **offered — asked explicitly every
time, never assumed, both optional** — before planning and implementation start
([ADR-010](docs/technical/adr/010-spec-first-gherkin-specs.md)):

1. **An implementation design artifact**, published with the Artifact tool, before any
   branch exists: how the change is built in code — the layers and files it touches, type
   and wire-contract changes, the data flow, and the test plan
   ([glossary](docs/glossary.md#story-workflow)). It's ephemeral — scoped to this one
   story, never committed as a file. Fold anything worth keeping into the permanent docs
   once the story ships, then let the artifact go. A **screen design** is a separate
   artifact, offered the same way and under the same rules, and only when the story has
   new UI.
2. **A failing executable spec**, after the branch is created, before planning or
   implementation. Write the scenario as a `.feature` file plus driver code at the
   appropriate **Test Level** (`docs/glossary.md`) under `specs/<concept>/<test level>/`,
   generate it, and confirm it fails for the right reason before any implementation code is
   written. Then tag it `@fail` (every Test Level): it stays green while it fails, and turns
   red once it passes, so the change that implements it removes the tag. CI refuses the tag
   (`pnpm specs:no-pending`), so a PR can't merge with it.

Once planning starts, the [Collaboration workflow](#collaboration-workflow-github) applies
(branch per issue, PR with `Closes #n`, review passes, ask before merge).

## Commands

The other standard scripts (`dev`, `typecheck`, `preview`, `format`, `test:watch`,
`test:verbose`) are in `package.json` and `README.md`; the table below lists the ones that
gate a change and the project-specific ones.

| Command | What it does | Runs in | Gates done | ADR |
|---|---|---|---|---|
| `pnpm build` | Type-check (`tsc -b`) and production build | CI | ✓ | |
| `pnpm lint` | oxlint, including the `jsx-a11y` plugin | CI, Stop hook | ✓ | ADR-008 |
| `pnpm comments:no-issue-refs` | Fails on an issue number (`#n`) in a comment under `src/`, `specs/` or `e2e/` | CI, Stop hook | ✓ | |
| `pnpm format:check` | Prettier check | CI | ✓ | |
| `pnpm arch` | Steiger (FSD inside the UI) and dependency-cruiser (layer rules) | CI, Stop hook | ✓ | ADR-004, ADR-009 |
| `pnpm specs:no-pending` | Fails while any spec still carries `@fail` | CI (not the Stop hook) | ✓ | ADR-010 |
| `pnpm arch:specs` | dependency-cruiser on `specs/`; separate from `pnpm arch` | CI, Stop hook | ✓ | ADR-010, ADR-011 |
| `pnpm test` | Vitest run, summary output; includes the `domain` Gherkin specs | local | ✓ | |
| `pnpm test:coverage` | Vitest with coverage; enforces the `src/domain` 100% threshold | CI, Stop hook | ✓ | |
| `pnpm test:e2e` | bddgen, then Playwright with real WebRTC via a local self-hosted relay | CI | ✓ | ADR-007, ADR-010, ADR-011 |
| `pnpm test:e2e:real-world` | Same specs against production signaling (public Nostr relays) | nightly, manual | | ADR-007 |
| `pnpm test:e2e:ui` | Playwright UI mode, for local debugging | local | | |
| `pnpm test:integration` | bddgen, then the integration Test Level only (Playwright projects `*-integration`) | local | | ADR-011 |
| `pnpm test:specs` | Every executable Gherkin spec: the domain level in Vitest, then the e2e and integration levels | local | | ADR-010 |
| `pnpm deadcode` | knip: unused exports, files and dependencies | CI, Stop hook | ✓ | |
| `pnpm docs:dev` | The docs site (`site/`) with live reload, under `/estimate/` | local | | ADR-012 |
| `pnpm docs:build` | Builds the docs site; fails on an unlinked spec or a broken link | CI, docs-site deploy | ✓ | ADR-012 |
| `pnpm docs:preview` | Serves the built docs site locally | local | | ADR-012 |
| `pnpm docs:mermaid` | Parses changed Mermaid blocks and flags GitHub gotchas | local | | |
| `pnpm metrics` | Advisory complexity/size hotspots in the diff; never gates | local | | |
| `pnpm review:floor` | Minimum review risk of the branch plus working tree; prints JSON | local | | |
| `pnpm review:guide` | Renders the Review guide page; prints HTML | local | | |
| `pnpm review:signals` | Evidence for the Review guide's risk reviewer; prints JSON | local | | |

Every command with a ✓ must pass before a change counts as complete. They also run as
required checks in CI (`.github/workflows/ci.yml`) on every PR and push to `main` — running
them locally first is a courtesy that catches failures before you push, not the only gate.
`pnpm test` is the one exception: CI runs it as `pnpm test:coverage`.
`pnpm test:e2e:real-world` never gates a PR.

Details that don't fit a cell:

- **`pnpm arch`**<br>
  The dependency-cruiser layer rules also run alone as `pnpm arch:layers`.
- **`pnpm arch:specs`**<br>
  e2e driver code may not import `src/`, and domain driver code only `src/domain`
  (ADR-010); the integration harness only adapters, outbound ports and domain, and other
  integration code only port and domain types (ADR-011).
- **`pnpm test:coverage`**<br>
  Includes the `domain` Gherkin specs.
- **`pnpm test:e2e`**<br>
  Includes the integration Test Level.
- **`pnpm test:e2e:real-world`**<br>
  Runs nightly and on manual dispatch in `.github/workflows/e2e-real-world.yml`.
- **`pnpm test:specs`**<br>
  Uses the Playwright projects `*-bdd` and `*-integration`, and runs both runners even if
  the first fails.
- **`pnpm docs:mermaid`**<br>
  Parses every Mermaid block in the changed Markdown files with GitHub's Mermaid major
  version. Comes with the product-documentation plugin, whose review and authoring skills
  run it; `pnpm docs:mermaid <file>...` checks given files.
- **`pnpm metrics`**<br>
  `pnpm metrics all` covers all of `src/`.
- **`pnpm review:floor`**<br>
  Reads `docs/technical/pr-review-catalogue.md`. The `pr-review-guide` plugin's hook shows
  the same floor after `gh pr create`; run it by hand when no floor appears.
  `pnpm review:floor <commit>` covers the changes since a commit.
- **`pnpm review:guide`**<br>
  Run by `/pr-review-guide`. Built from the floor, signals and `pr-review-guide:reviewer`
  answer files (`--floor`, `--signals`, `--agent`; optional `--covers`, `--title`), plus the
  branch diff, the import edges it adds and removes and the exports it changes, which it
  reads itself for the changeset map.
- **`pnpm review:signals`**<br>
  Run by `/pr-review-guide`, on the branch plus working tree. File history, metrics,
  changed-line coverage (runs the unit tests), dependency diff and audit; each section may
  say "not available".

## Claude Code tooling

- **Where it lives**<br>
  Project-owned Claude Code tooling lives in `.claude/` (versioned). The doc,
  `pr-review-guide` and accessibility reviews below are skills-directory plugins, one folder
  each in `.claude/skills/<name>/` holding the skill(s), reviewer agent(s), and any hooks,
  scripts, or shared reference files.
- **Loading**<br>
  Claude Code loads each as `<name>@skills-dir` without an install once the folder is
  trusted.
- **Names**<br>
  A plugin's agent is named `<name>:<agent>`, and a nested skill is invoked as
  `<name>:<skill>`. The `product-documentation` plugin is the one with more than one skill
  (`skills/review/` and `skills/authoring/`); the rest have exactly one, loaded straight from
  the plugin root.
- **Worktrees**<br>
  In a desktop worktree session the plugins come from the main checkout, so a change to one
  on the branch takes effect only after the merge (apart from scripts run through `pnpm`).

The plugins and hooks:

- **`product-documentation` plugin**<br>
  Its skills share one Definition of Good (`references/definition-of-good.md`, owned
  entirely by this plugin, never in this file); it also holds the script behind
  `pnpm docs:mermaid` (`scripts/mermaidCheck.ts`). Load `product-documentation:authoring`
  before any edit, however small, that adds or changes prose, tables or diagrams in `docs/`,
  `README.md`, `AGENTS.md` or prose Markdown under `.claude/skills/`; for a structural edit
  it shows a clause inventory and waits for an explicit go-ahead before applying the edit.
  This file's own "Concept docs" section below is read only for where a doc belongs (the
  domain/technical split), never as a source of what makes a doc good.
- **`pr-review-guide` plugin**<br>
  `/pr-review-guide` builds the Review guide of the branch on request, published as a
  private artifact; changes no code. The plugin also holds the floor hook after
  `gh pr create` and the scripts behind `pnpm review:*`, and its manual in
  `.claude/skills/pr-review-guide/docs/` (start with its `README.md`).
- **`/accessibility-review`**<br>
  Read-only accessibility audit run in the `accessibility-review:reviewer` agent. Covers
  judgment calls oxlint's `jsx-a11y` plugin and the `jest-axe`/`@axe-core/playwright` scans
  can't make: ARIA pattern appropriateness, focus-order sanity, live-region needs, contrast
  judgment calls outside the e2e scan's scope (see ADR-008). Defaults to the current diff;
  `/accessibility-review all` for a full audit, or pass a path. Groups its findings as in
  scope, pre-existing and ideas, and asks where to track the latter two.
- **Hooks**<br>
  Configured in `.claude/settings.json`: an attribution block (inline in `settings.json`), a
  write guard, a per-file `oxlint` check and the Stop hook. The last three are scripts in
  `.claude/hooks/` (`stop-checks.sh` for the Stop hook), the source for what each one does.

Architecture review and code placement come from the **`react-webapp-architecture` plugin**
(personal marketplace `agiledojo-plugins`, installed with `--scope local`; `.worktreeinclude`
carries that setting into new worktrees). It brings its own standard (default layout, layer
table, rules) and reads nothing of this repo but the code:

- **`/react-webapp-architecture:review`**<br>
  Read-only architecture audit: layer and FSD slice placement, public-API quality, slice
  cohesion and component/hook design smells. Defaults to the current diff; `all` for a full
  audit, or pass a path.
- **code-placement skill**<br>
  Loaded automatically before creating a new file under `src/` or moving code between
  layers or slices.
- **Exceptions to the standard**<br>
  They live at the code as `// architecture-exception: <rule-name> — <reason>` comments (for
  example the `default-layout` exception in `src/app/main.tsx`), not in a doc.

Clean-code review comes from the **`clean-code` plugin** (same marketplace, installed the
same way). It also brings its own standard and reads nothing of this repo but the code:

- **`/clean-code:review`**<br>
  Read-only clean-code audit: constrained primitives that should be self-validating types,
  states written as comments instead of types, and comments that restate code, carry
  history or issue numbers, hold long rationale or copy UI wording. Defaults to the current
  diff; `all` for a full audit, or pass a path.
- **writing skill**<br>
  Loaded automatically before writing or changing source code, including tests.

Where either plugin isn't installed (a fresh clone, a cloud session, another agent), say so
in the PR instead of skipping its review silently, and ask the Developer to run it. Its
writing or code-placement skill won't have loaded either.

## Code conventions

- **Strict TypeScript**<br>
  `strict: true` and `noUncheckedIndexedAccess: true` — don't loosen these.
- **Clean code**<br>
  A type with a constraint between its fields (an ordering, a required relationship) is
  constructible only through a factory that enforces it, never as a bare structurally typed
  interface, so illegal states can't be represented. A comment says only a local,
  non-obvious why or a warning. This repo uses the data form: `createEstimate()` in
  `src/domain/estimate/estimate.ts`, a `Result`-returning factory plus a compile-time-only
  phantom brand, so the type stays plain, JSON-transparent data. The full standard is the
  `clean-code` plugin's (`self-validating-types`, `type-over-comment`, the comment rules).
- **Pure domain**<br>
  `src/domain` is pure and framework-free: no React, no I/O, no network/storage imports.
  dependency-cruiser forbids it from importing anything outside itself and oxlint forbids I/O
  globals (layers: ADR-009; FSD inside the UI: ADR-004).
- **Full domain coverage**<br>
  `pnpm test:coverage` enforces 100% statements, branches, functions and lines for
  `src/domain` (threshold in `vite.config.ts`). `testHelpers.ts` and `testFixtures.ts` are
  excluded, since their only untested content is deliberately untested defensive throws.
  Why `pnpm deadcode` matters here: exported-but-uncalled code could otherwise hide from the
  threshold behind a barrel re-export.
- **Nocturne is verbatim**<br>
  Don't edit `src/design/nocturne.css` to add app-specific styling: it is a verbatim,
  unmodified port of the design system's canonical stylesheet. New patterns built from
  Nocturne primitives (e.g. `radio-tile.css`) go in their own file. Why: `nocturne.css` stays
  a clean diff against its source if the design system is ever re-pulled.
- **Structured guard results**<br>
  Guard/validation functions return structured results (`{fired, deviationPct}`,
  `{ok, value/error}`) rather than throwing or returning bare booleans, so callers can
  access the reasoning, not just the verdict.
- **Single-fire assertions**<br>
  A test asserting a callback fired in response to one simulated user action asserts
  `toHaveBeenCalledTimes(1)` alongside `toHaveBeenCalledWith(...)` — see
  `PhasePicker.test.tsx`'s step-dot/nudge-arrow tests. Why: `toHaveBeenCalledWith` alone
  also passes when the callback fires twice, once right and once wrong, as with a click
  handler that also triggers a parent's pointerdown listener through bubbling.

## Accessibility & browser support

Automated accessibility checking (oxlint `jsx-a11y`, `jest-axe` component scans,
real-browser `@axe-core/playwright` e2e scans, and the deliberate, tracked
`color-contrast` exclusion) is documented in
[ADR-008](docs/technical/adr/008-accessibility-testing-strategy.md).

- **Supported browsers**<br>
  The last 2 versions of evergreen Chrome, Firefox, Safari, and Edge. No IE11 or other
  legacy-engine support — Vite's own defaults already target modern JS, so this is a
  statement of intent for manual QA and bug triage (e.g. "does this reproduce on the oldest
  browser we claim to support"), not a build-time enforcement mechanism.

## Commit conventions

- **No AI attribution**<br>
  Do not add a `Co-Authored-By: Claude` (or similar AI co-author) trailer to commit
  messages, or a Claude/Anthropic attribution footer to PR bodies, in this repo.
- **New commits, not amends**<br>
  Prefer new commits over amending; one logical change per commit.

## Collaboration workflow (GitHub)

Repo is solo-maintained (the Developer + Claude Code, no other human collaborators).

- **All changes**<br>
  Every change, from a one-line typo fix to a full issue, goes through a branch + PR.
  `main`'s branch protection requires the `ci-passed` and PR title lint status checks with
  `enforce_admins` on, so direct pushes are rejected outright. A trivial/no-issue change can
  use any descriptive branch name and skip `Closes #n`.
- **Issue-sized work**<br>
  One branch per issue (`issue-<n>-<slug>`), PR opened with `Closes #n` in the description,
  squash-merge into `main`.
- **PR titles**<br>
  Must follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat: ...`,
  `fix: ...`, `chore: ...`, `docs: ...`, etc.) — squash-merging makes the PR title the
  commit message on `main`, and [release-please](docs/technical/runbook.md#versioning--releases)
  parses that history to cut releases. Enforced as a required status check
  ([PR title lint](docs/technical/runbook.md#how-releases-are-cut)); `pnpm install` also wires
  up a local `commit-msg` hook that warns (non-blocking) on individual commits.
- **Opening a PR**<br>
  1. Push first; never commit to `main`.
  2. Open the PR only when none of yours is open (release-please's excepted).
  3. Fill in `.github/pull_request_template.md` (a one-sentence why, special things to
     note, a change outline) and pass it to `gh pr create --body-file`; the title is a
     Conventional Commit.
  4. The `pr-review-guide` plugin's hook then shows the review floor of the PR (minimum
     risk, categories and the files that matched each); name it in your answer, first.
     Where the plugin isn't loaded and no floor appears, run `pnpm review:floor` yourself.
- **Review guide**<br>
  The PR body carries no review guide. When the Developer asks for one while reviewing, run
  `/pr-review-guide`: it builds the **Review guide** as a private artifact for the pushed
  branch as it is now; run it again for a newer commit.
- **Review**<br>
  After opening the PR, run the code review, then each read-only review whose trigger the
  PR matches (details below the table). Apply confirmed in-scope fixes, code and doc alike,
  as follow-up commits on the same branch; track pre-existing findings and follow-ups where
  the review's relay asks.

  | Review | Run when the PR touches | Command | Covers |
  |---|---|---|---|
  | Code review | anything | `code-review` skill, `medium origin/main...HEAD` | an independent pass over the diff |
  | Architecture | `src/` | `/react-webapp-architecture:review` | layer and FSD slice placement, design judgment calls |
  | Clean code | `src/`, `specs/` | `/clean-code:review` | comments, value types and states against the plugin's standard |
  | Security | `src/`, dependencies, workflows, hooks and scripts | `/security-review` | this app's own threats |
  | Accessibility | interactive `src/` UI, visual styling or DOM structure | `/accessibility-review` | ARIA patterns, focus order, live regions, contrast (ADR-008) |
  | Docs | `docs/`, `README.md`, `AGENTS.md`, `.claude/skills/`, module structure, `package.json` scripts | `/product-documentation:review` | the diff (its default) |

  - **Code review**<br>
    Medium by default and higher for anything touching `src/domain`, `src/adapters` or
    `src/application`; never low, which makes one pass over source hunks and skips tests and
    docs. Always pass the target (effort level, then target): without it the skill picks its
    own diff command, and on a pushed branch `git diff @{upstream}...HEAD` is empty. The
    skill is built into Claude Code and is not versioned here.
  - **Security**<br>
    Triggered by `src/`, the dependencies in `package.json` or `pnpm-lock.yaml`,
    `.github/workflows/` or `.github/actions/`, `.githooks/`, the root `scripts/`,
    `e2e/relay-server.mjs`, or the hooks, scripts and `settings.json` under `.claude/`.
    `/security-review` is built into Claude Code and covers the threats CodeQL's generic
    rules don't model: untrusted input such as peer messages and loaded session files,
    secrets and permissions in workflows, shell commands in hooks and scripts.
  - **Accessibility**<br>
    Triggered by ARIA roles, focus handling, dynamic content, new color-token pairings, or
    DOM/layout reordering.
  - **A review that finds nothing at once**<br>
    If a review answers `(none)` or reports nothing within seconds, check in its transcript
    that it read a non-empty diff. If not, fetch `origin/main`, make sure the branch is
    pushed, and rerun it with the target.
- **Automated feedback**<br>
  Before asking about the merge, read what GitHub itself says about the PR, wait until the
  checks have finished (CodeQL and the other bots comment only after a push), and treat each
  item as a review finding: fix it as a follow-up commit, or answer it with the reason. A
  green `ci-passed` does not mean there is nothing to read.
  ```sh
  gh pr checks <n> --watch                             # block until the checks have finished
  gh api repos/cfisch3r/estimate/pulls/<n>/comments   # inline comments, including bots
  gh pr view <n> --json reviews,comments               # review bodies and conversation
  gh api "repos/cfisch3r/estimate/code-scanning/alerts?pr=<n>&state=open"
  ```
- **Merge gate**<br>
  Always ask the Developer whether they want to personally review the PR before merging —
  even after the automated review comes back clean (a review that read no diff is not a
  clean review) and the automated feedback has been read and answered. Never auto-merge
  without asking.
- **Tracking**<br>
  Plain GitHub issues; [Picking the next task](#picking-the-next-task) covers the board and
  milestones.

## Concept docs: domain vs. technical

Where a new doc goes, not what makes it good — the Definition of Good (scannable form,
diagram conventions, table/YAML structure, terminology, the proven-doc-elements
catalogue) lives entirely in the `product-documentation` plugin's
`.claude/skills/product-documentation/references/definition-of-good.md`, not here.

`docs/domain/` and `docs/technical/` are two different models of the same system, not two
depths of the same thing:

- **Domain docs**<br>
  The domain concept docs (`docs/domain/concepts/`) and the PRD (`docs/domain/prd.md`)
  describe what EstiMate does — process, information model, rules — independent of how
  it's built.
- **Technical docs**<br>
  The technical concept and architecture docs (`docs/technical/concepts/`) describe how the
  domain model is realized in code, and depend on it — never the reverse.

For this repo, "the source" in the rubric's naming rule means the real type or const in
`src/`: a YAML info model's or a table's field names must match it.
