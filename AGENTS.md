# AGENTS.md

Instructions for any AI coding agent working in this repository.

## Project context

EstiMate is a live three-point estimation tool for dev teams. `docs/domain/` and
`docs/technical/` are two different models of the same system, not two depths of the same
thing: domain describes what EstiMate does (process, information model, rules),
independent of how it's built; technical describes how the domain model is realized in
code, and depends on it — never the reverse. Before making non-trivial changes, read:

**Domain**

- `docs/domain/prd.md` — product requirements: problem, goals, non-goals, primary user &
  core flow, non-functional requirements, open questions, future phases
- `docs/domain/concepts/live-collaboration.md` — domain concept: the Live and Manual mode
  processes, the Session/Item/Estimate/Participant/RosterEntry information model, the
  item lifecycle, and the rules (privacy before reveal, no mid-session mode switch, late
  join and reconnect land on the correct view, both modes are interchangeable at the
  report)
- `docs/domain/concepts/estimation-method.md` — domain concept: the three-point estimation
  process, the Estimate/AggregateResult/uncertainty-level information model, and the
  bias-guard rules
- `docs/domain/concepts/session-persistence.md` — domain concept: saving a session to a
  file and resuming it, the saved-session information model, and the rules (unsaved-changes
  warning, whole-or-nothing restore, load only before a mode starts)
- `docs/domain/concepts/screen-flow.md` — domain concept: the screen-flow diagram and
  per-screen content table for Mode selection, Workspace, Join Session, Participant
  Estimate View, and Session Summary

**Technical**

- `docs/technical/architecture.md` — the technical architecture in arc42 form: context view, layer and component views, crosscutting concepts, risks. Start here for where code belongs
- `docs/technical/architecture-rules.md` — the architecture rules with what enforces each; cite them by name in reviews
- `docs/technical/pr-review-catalogue.md` — the PR review catalogue: named categories of change with a minimum risk each, so a review can cite them by name (`wire-contract`, `domain-math`); the data block is read by `pnpm review:floor`; how the floor and the Review guide work is in the plugin's manual, `.claude/skills/pr-review-guide/docs/`
- `docs/technical/adr/001-live-collaboration-architecture.md` — accepted decision on the peer-to-peer live-collaboration architecture
- `docs/technical/adr/002-testing-strategy.md` — accepted decision on the layered test strategy: unit/component, plus a thin Playwright e2e layer since #26 landed the real browser-connection behaviour that was this ADR's own trigger — see that ADR's 2026-09-07 and 2026-09-30 updates, and ADR-007 for the e2e layer's own design
- `docs/technical/adr/007-e2e-dual-mode-signaling.md` — accepted decision on dual-mode signaling for the Playwright e2e suite: a locally self-hosted relay by default (blocking CI), production Nostr relays in a separate nightly/manual job
- `docs/technical/adr/003-session-reliability-model.md` — accepted decision on who owns live-session state and what reconnect restores: facilitator-authoritative rounds, a values-free submission roster in the snapshot, acknowledged submissions with a kind-driven retry policy, stable client identity, and role-asymmetric link state. **Read before working #9, #60, #61, #62, or #63** — it is the design anchor for all of them; the ADR's own status line tracks which elements have landed, rather than duplicating that list here.
- `docs/technical/concepts/collaboration-mode.md` — Live mode technical concept: the components, join flow, participant estimate round, facilitator reveal / retry-round flow, the snapshot pull on connect and reconnect, moving between items, screen flow and stores. Implements `docs/domain/concepts/live-collaboration.md`
- `docs/technical/concepts/peer-transport.md` — peer transport technical concept: the Trystero P2P network layer, the connection state machine, why connections drop, the wire actions and the trust boundary
- `docs/technical/concepts/connection-diagnosis.md` — connection diagnosis technical concept: what each browser records about its live-session connections, the ways into the `/diagnosis` report, the attempt lifecycle, and what an entry may hold
- `docs/technical/concepts/session-persistence.md` — session persistence technical concept: the
  saved session in the domain, the session-file port and adapter, the save and open flows, the
  version-1 file format, the file name and the rejection codes. Implements
  `docs/domain/concepts/session-persistence.md`
- `docs/technical/concepts/estimation-engine.md` — the estimation engine's detailed design (aggregation, the `Estimate` value type, bias guards). Implements `docs/domain/concepts/estimation-method.md`
- `docs/technical/concepts/e2e-testing.md` — E2E testing technical concept: the Playwright/fixture/signaling component wiring, the dual-mode (local relay / real-world) build-and-run flows, and the spec-to-wire-action coverage map
- `docs/technical/concepts/integration-testing.md` — integration testing technical concept: the steps/driver/harness wiring across the Node and browser sides, how drivers follow the ports, adding a port or a fault, the import rules
- `docs/technical/runbook.md` — deployment & release runbook: the IONOS Deploy Now CD pipeline, the docs site's build and GitHub Pages deploy, secrets, troubleshooting, and versioning/release process
- `docs/technical/adr/004-feature-sliced-design-architecture.md` — accepted decision on Feature-Sliced Design (FSD) as the enforced architecture: the adopted layer set (`app/pages/widgets/features/entities/shared`), the slice mapping, and the completed follow-ups (store decomposition, see ADR-005; advisory `pnpm metrics` hotspots instead of a metrics ratchet). The `react-webapp-architecture` plugin's code-placement skill has the day-to-day "which layer, then which slice does new code belong in" guidance; `steiger.config.ts` is the enforcement source of truth for layer/slice/public-API boundaries
- `docs/technical/adr/005-session-store-decomposition.md` — accepted decision on splitting the monolithic session store into three per-concern stores (`session.ts`, `connection.ts`, `round.ts`, now in `src/application/stores`; navigation is out of scope — see ADR-006). Implemented in issue #111.
- `docs/technical/adr/006-router-adoption.md` — accepted decision on replacing the hand-rolled `currentScreen`/`goToScreen` navigation state with `react-router`, resolving an FSD layer-direction conflict ADR-005 hit
- `docs/technical/adr/008-accessibility-testing-strategy.md` — accepted decision on the three-layer automated accessibility stack (oxlint `jsx-a11y`, `jest-axe` component scans, real-browser `@axe-core/playwright` e2e scans) and the deliberate, tracked `color-contrast` exclusion (issue #123)
- `docs/technical/adr/009-architecture-style-fsd-vs-hexagonal-core.md` — accepted decision to replace FSD-everywhere with a hexagonal core plus an FSD UI, staged in three steps, all done (stages 1 and 2 were the `src/domain/` and `src/adapters/` extractions; stage 3 was the `src/application/` extraction, 3a-3d; 3d split the UI-only `entities/session` slice into `entities/item` and `entities/estimate`; 3b-1 moved the store rules into `src/domain`, 3c split the provider (then `NetworkProvider`, now `LiveSessionProvider`) into a framework-free live-session controller plus a thin shell in `src/app`; that controller has since been split into the live link and two role components). It governs where non-UI code goes; ADR-004 and ADR-005 describe the pre-extraction layout (stores and use cases are now in `src/application`). Read it before proposing structural moves of non-UI code
- `docs/technical/adr/010-spec-first-gherkin-specs.md` — accepted decision on spec-first development: a `specs/<concept>/<test level>/` tree of executable Gherkin specs (`playwright-bdd` for the `e2e` Test Level, `quickpickle` for the `domain` one), dependency-cruiser rules keeping `e2e` driver code out of `src/` and `domain` driver code on `src/domain` only, shared `e2e` driver code in `specs/shared/e2e/`, and the two asked-not-assumed workflow steps in [Picking the next task](#picking-the-next-task)
- `docs/technical/adr/011-integration-test-level.md` — accepted decision on the `integration` Test Level: outbound adapters driven through their ports on a real-browser harness page, port drivers derived from the port types, browser-level fault injection only; replaces ADR-010's deferred `protocol` Test Level
- `docs/technical/adr/012-docs-website.md` — accepted decision on the docs site: VitePress in the `site/` workspace package, built from `docs/` and `specs/` and published with GitHub Pages; spec pages generated from the `.feature` files, and a build that refuses a spec no doc links to, so **every new `.feature` file needs a link from the doc rule it checks**

**Shared**

- `docs/glossary.md` — the vocabulary for architecture (layer, type, aggregate, entity, value object, inbound/outbound adapter, port, FSD slice/segment), review, testing, the story workflow and the domain concepts, and which words to avoid; use these terms and add new ones there
- `design_handoff_estimate_app/` — the original design reference (Nocturne design system, clickable HTML prototype). Not production code to copy directly.
- `design_handoffs/epic-0010-screen-design-review/` — the Epic-0010 redesign handoff; **supersedes the entry flow** of the original handoff (mode-selection screen + unified Workspace) and is the source of truth for the participant estimating and facilitator reveal flows.
- `design_handoffs/design_handoff_uncertainty_range/` — the Phase Picker + guidance-aware Range Bar handoff for PRD §5's cone-of-uncertainty guard; high-fidelity design reference, not literal production code (see its README for known implementation deviations).
- `design_handoffs/design_handoff_workspace_redesign/` — the merged-card/grouped-fields/adjacent-nav Workspace redesign handoff (single-user Workspace, facilitator live mode, participant estimate view); low-fidelity wireframe reference, not literal production code (see its README for the app's real Nocturne components and screen-by-screen spec).

## Picking the next task

The Developer names the next issue directly — there is no automated backlog-walking. The
**EstiMate Roadmap** GitHub Project board is being retired, and whether `epic`-labeled
issues keep being used at all is undecided; don't assume either one when reasoning about
priority. If asked to start "the next issue" or "the next task" without a number, ask the
Developer which one — never guess from issue order, labels, or the board.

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

Milestones are retired: the closed `M0`–`M3` remain only as historical record.

## Commands

```
pnpm dev                  # start the dev server
pnpm build                # type-check (tsc -b) and production build
pnpm typecheck            # type-check only (tsc -b), no bundling
pnpm preview              # serve the production build locally
pnpm lint                 # oxlint
pnpm arch                 # steiger (FSD inside the UI) and dependency-cruiser (layer rules, `pnpm arch:layers`)
pnpm specs:no-pending     # fails while any spec still carries @fail (ADR-010); runs in CI, not in the Stop hook
pnpm arch:specs           # dependency-cruiser on specs/ (e2e driver code may not import src/, domain driver code only src/domain, ADR-010; the integration harness only adapters, outbound ports and domain, other integration code only port and domain types, ADR-011); separate from `pnpm arch`, but runs in CI and the Stop hook
pnpm format               # prettier --write
pnpm format:check         # prettier --check
pnpm test                 # vitest run, summary output; includes the `domain` Gherkin specs
pnpm test:watch           # vitest in watch mode
pnpm test:verbose         # vitest run, every individual test name and result
pnpm test:coverage        # vitest run --coverage; also enforces the `src/domain` 100% threshold below; includes the `domain` Gherkin specs
pnpm test:e2e             # bddgen (ADR-010), then Playwright, real WebRTC via a local self-hosted relay (ADR-007); includes the integration Test Level (ADR-011)
pnpm test:e2e:real-world  # same specs against production signaling (public Nostr relays)
pnpm test:e2e:ui          # Playwright UI mode, for local debugging
pnpm test:integration     # bddgen, then the integration Test Level only (Playwright projects `*-integration`, ADR-011)
pnpm test:specs           # every executable Gherkin spec (ADR-010): the domain level in Vitest, then the e2e and integration levels (Playwright projects `*-bdd` and `*-integration`); runs both runners even if the first fails
pnpm deadcode             # knip — unused exports/files/dependencies
pnpm docs:dev             # the docs site (site/, ADR-012) with live reload, under /estimate/
pnpm docs:build           # build the docs site; fails on a spec no doc links to, or a broken link
pnpm docs:preview         # serve the built docs site locally
pnpm docs:mermaid         # parse every Mermaid block in the changed Markdown files with GitHub's Mermaid major version, and flag the GitHub gotchas (product-documentation plugin); `pnpm docs:mermaid <file>...` for given files
pnpm metrics              # advisory complexity/size hotspots in the diff (`pnpm metrics all` for src/); never gates
pnpm review:floor         # minimum review risk of the branch plus working tree from docs/technical/pr-review-catalogue.md (`pnpm review:floor <commit>` for changes since a commit); prints JSON
pnpm review:guide         # render the Review guide page from the floor, signals and `pr-review-guide:reviewer` answer files (`--floor`, `--signals`, `--agent`; optional `--covers`, `--title`), plus the branch diff, the import edges it adds and removes and the exports it changes, which it reads itself for the changeset map; prints HTML
pnpm review:signals       # evidence for the Review guide's risk reviewer on the branch plus working tree: file history, metrics, changed-line coverage (runs the unit tests), dependency diff and audit; each section may say "not available"; prints JSON
```

Run `pnpm build`, `pnpm lint`, `pnpm arch`, `pnpm arch:specs`, `pnpm specs:no-pending`, `pnpm format:check`,
`pnpm test`, `pnpm test:coverage`, `pnpm deadcode`, `pnpm docs:build`, and `pnpm test:e2e` before considering
any change complete. (`pnpm test:e2e:real-world` is not part of that list — it runs nightly and on
manual dispatch only, never gates a PR.) These
also run as required checks in CI (`.github/workflows/ci.yml`) on every PR and push to
`main` — running them locally first is a courtesy that catches failures before you push,
not the only gate.

Project-owned Claude Code tooling lives in `.claude/` (versioned). The doc, PR review guide and
accessibility reviews below are skills-directory plugins, one folder each in
`.claude/skills/<name>/` holding the skill(s), reviewer agent(s), and any hooks, scripts,
or shared reference files. Claude Code loads each as `<name>@skills-dir` without an install
once the folder is trusted; a plugin's agent is named `<name>:<agent>`, and a nested skill
is invoked as `<name>:<skill>` (the `product-documentation` plugin below is the one with
more than one skill — `skills/review/` and `skills/authoring/` — the rest have exactly
one, loaded straight from the plugin root). In a desktop worktree session the plugins
come from the main checkout, so a change to one on the branch takes effect only after the
merge (apart from scripts run through `pnpm`).

- **`product-documentation` plugin** — two skills sharing one Definition of Good
  (`references/definition-of-good.md`, owned entirely by this plugin, never in this file),
  plus the script behind `pnpm docs:mermaid` (`scripts/mermaidCheck.ts`):
  - **`/product-documentation:review`** — read-only documentation audit fanned out
    across three parallel agents — `product-documentation:consistency-reviewer`
    (accuracy against shipped code, plugin docs against plugin files, cross-reference
    integrity, internal consistency — this is the one angle that reads this repo's own
    docs/code as ground truth),
    `product-documentation:quality-reviewer` (conformance to the plugin's own Definition
    of Good), and `product-documentation:completeness-reviewer` (a diff-mode-only
    content-inventory check catching requirement-bearing content silently dropped during
    a merge/shorten/remove edit in docs or plugin prompts, since a broken-link check
    alone can't see that). The skill merges and dedupes their findings before relay.
    Diff mode runs all three;
    `/product-documentation:review all` and a path run consistency + quality only (no
    old-vs-new baseline exists outside a diff). This file's own "Concept docs" section
    below is read only for where a doc belongs (the domain/technical split), never as a
    source of what makes a doc good. Reports severity-ranked findings grouped as in
    scope, pre-existing and ideas, asks where to track the latter two, and applies
    nothing.
  - **`product-documentation:authoring`** — not user-invocable; auto-loads before any
    edit, however small, that adds or changes prose, tables or diagrams in `docs/`,
    `README.md`, `AGENTS.md` or prose Markdown under `.claude/skills/`. Applies the
    Definition of Good while drafting, and for a structural edit to existing content runs
    the same clause-inventory check the completeness reviewer runs, showing
    kept/paraphrased/dropped and waiting for an explicit go-ahead before applying the
    edit — the same ask-don't-assume pattern ADR-010 already established for specs.
- **`/pr-review-guide`** — builds the Review guide of the branch on request, for a reader who
  wants to know where to look. The `pr-review-guide:reviewer` agent starts from the deterministic floor
  (`pnpm review:floor`, see `docs/technical/pr-review-catalogue.md`), may raise the risk and name hot spots but
  never lower the floor, and replies with one JSON answer (risk, categories, hot spots,
  skim-only files, what each changed source file is for, what could not be verified). `pnpm review:guide` turns that into a page,
  which is published as a private artifact. Changes no code. Its plugin also holds the floor
  hook after `gh pr create` and the scripts behind `pnpm review:*`, and its manual in
  `.claude/skills/pr-review-guide/docs/` (start with its `README.md`).
- **`/accessibility-review`** — read-only accessibility audit run in the
  `accessibility-review:reviewer` agent. Covers judgment calls oxlint's `jsx-a11y` plugin and
  the `jest-axe`/`@axe-core/playwright` scans can't make: ARIA pattern appropriateness,
  focus-order sanity, live-region needs, contrast judgment calls outside the e2e scan's
  scope (see ADR-008). Defaults to the current diff; `/accessibility-review all` for a
  full audit, or pass a path. Groups its findings as in scope, pre-existing and ideas, and
  asks where to track the latter two.
- **Hooks** (`.claude/settings.json` + `.claude/hooks/`):
  - **Attribution block**<br>
    A `PreToolUse` Bash block on Claude/Anthropic attribution trailers in commit messages
    and PR bodies.
  - **Write guard**<br>
    A `PreToolUse` hard block on writes outside the repo (apart from `~/.claude`, the
    `agiledojo-plugins` marketplace, the Obsidian inbox and the Claude scratchpad), on
    paths containing `..`, on edits under any `.git`, `node_modules` and `.env` files, and
    on edits to `nocturne.css`.
  - **Per-file lint**<br>
    A `PostToolUse` `oxlint` check of each edited file: surfaces output, never blocks.
  - **Stop checks**<br>
    A `Stop` hook running `pnpm lint` (including the `jsx-a11y` plugin), typecheck,
    `pnpm arch`, `pnpm arch:specs`, `pnpm deadcode` and `pnpm test:coverage` at the end of
    a turn. It skips every check when the working tree is the one of its last green run,
    and runs only `pnpm lint` and `pnpm deadcode` when nothing but `docs/` or Markdown
    changed since then (the PR review catalogue excepted). It blocks at most once per
    stop: a retry that still fails is reported to the Developer instead. A spec written
    before its implementation carries `@fail` (ADR-010), so the hook stays green while it
    waits.

Architecture review and code placement come from the **`react-webapp-architecture` plugin**
(personal marketplace `agiledojo-plugins`, installed with `--scope local`; `.worktreeinclude`
carries that setting into new worktrees). It brings its own standard (default layout, layer
table, rules) and reads nothing of this repo but the code:

- **`/react-webapp-architecture:review`** — read-only architecture audit run in the
  plugin's `reviewer` agent. Covers judgment calls Steiger/dependency-cruiser can't make: layer
  placement (domain / application / adapters / UI, store action vs use case), FSD slice
  placement, public-API quality, slice cohesion, component/hook design smells,
  cross-cutting composition placement. Defaults to the current diff; `all` for a full
  audit, or pass a path.
- **code-placement skill** — loaded automatically before creating a new file under `src/`
  or moving code between layers or slices.
- **Exceptions** to the plugin's standard live at the code as
  `// architecture-exception: <rule-name> — <reason>` comments (for example the round store's
  `patchItem` access), not in a doc.

Where the plugin isn't installed (a fresh clone, a cloud session, another agent), say so
in the PR instead of skipping the architecture review silently, and ask the Developer to
run it.

## Code conventions

- **TypeScript strict mode** (`strict: true`, `noUncheckedIndexedAccess: true`) — don't loosen these.
- **Domain types with invariants are self-validating value types, not bare interfaces.** If a type has a constraint between its fields (e.g. an ordering, a required relationship), it should only be constructible through a factory that enforces the constraint, so illegal states can't be represented — see `src/domain/estimate/estimate.ts`'s `createEstimate()` for the pattern (a `Result`-returning factory plus a compile-time-only phantom brand, so the type stays plain, JSON-transparent data). Don't reintroduce a bare structurally-typed interface for a concept that has a real invariant.
- **`src/domain` (including `domain/estimate`, formerly `/calc`) is pure and framework-free** — no React, no I/O, no network/storage imports. Functions there should be thoroughly unit-tested (100% coverage — statements, branches, functions, and lines — is enforced in CI via `pnpm test:coverage`'s `vite.config.ts` threshold; `testHelpers.ts` and `testFixtures.ts` are excluded from that threshold wholesale, since their only untested content is deliberately-untested defensive-throw branches; dependency-cruiser forbids the domain from importing anything outside itself and oxlint forbids I/O globals). `pnpm deadcode` (knip) also runs in CI to catch exported-but-uncalled code anywhere in `src/` before it can hide from that threshold behind a barrel re-export, and `pnpm arch` (Steiger and dependency-cruiser) catches FSD and layer boundary violations — see ADR-004.
- **Nocturne's `src/design/nocturne.css` is a verbatim, unmodified port** of the design system's canonical stylesheet — don't edit it to add app-specific styling. New composed patterns built from Nocturne primitives (e.g. `radio-tile.css`) live in their own file instead, so `nocturne.css` stays a clean diff against its source if the design system is ever re-pulled.
- Guard/validation functions return structured results (`{fired, deviationPct}`, `{ok, value/error}`) rather than throwing or returning bare booleans, so callers can access the reasoning, not just the verdict.
- **A test asserting a callback fired in response to one simulated user action should assert `toHaveBeenCalledTimes(1)` alongside `toHaveBeenCalledWith(...)`, not the latter alone.** `toHaveBeenCalledWith` passes whether the callback fired once correctly or twice (once right, once wrong) — it can't tell a clean single fire apart from a double-fire bug (e.g. a click handler that also triggers a parent's pointerdown listener via bubbling). See `PhasePicker.test.tsx`'s step-dot/nudge-arrow tests for the pattern.

## Accessibility & browser support

Automated accessibility checking (oxlint `jsx-a11y`, `jest-axe` component scans,
real-browser `@axe-core/playwright` e2e scans, and the deliberate, tracked
`color-contrast` exclusion) is documented in
[ADR-008](docs/technical/adr/008-accessibility-testing-strategy.md).

- **Supported browsers**: the last 2 versions of evergreen Chrome, Firefox, Safari,
  and Edge. No IE11 or other legacy-engine support — Vite's own defaults already
  target modern JS, so this is a statement of intent for manual QA and bug triage
  (e.g. "does this reproduce on the oldest browser we claim to support"), not a
  build-time enforcement mechanism.

## Commit conventions

- Do not add a `Co-Authored-By: Claude` (or similar AI co-author) trailer to commit messages in this repo.
- Prefer new commits over amending; one milestone/logical change per commit.

## Collaboration workflow (GitHub)

Repo is solo-maintained (Christian + Claude Code, no other human collaborators). As of 2026-09-18:

- **All changes** — from a one-line typo fix to a full issue — go through a branch + PR. `main`'s branch protection requires the `ci-passed` and PR-title-lint status checks with `enforce_admins` on, so direct pushes are rejected outright. A trivial/no-issue change can use any descriptive branch name and skip `Closes #n`.
- **Issue-sized work**: one branch per issue (`issue-<n>-<slug>`), PR opened with `Closes #n` in the description, squash-merge into `main`.
- **PR titles must follow [Conventional Commits](https://www.conventionalcommits.org/)** (`feat: ...`, `fix: ...`, `chore: ...`, `docs: ...`, etc.) — squash-merging makes the PR title the commit message on `main`, and [release-please](docs/technical/runbook.md#versioning--releases) parses that history to cut releases. Enforced as a required status check ([PR title lint](docs/technical/runbook.md#how-releases-are-cut)); `pnpm install` also wires up a local `commit-msg` hook that warns (non-blocking) on individual commits.
- **Opening a PR**: fill in `.github/pull_request_template.md` (a one-sentence why, special things to note, a change outline) and pass it to `gh pr create --body-file`; the title is a Conventional Commit. Push first, never commit to `main`, and open the PR only when none of yours is open (release-please's excepted). The pr-review-guide plugin's hook then shows the review floor of the PR (`pnpm review:floor`: minimum risk, categories and the files that matched each); name it in your answer, first. Where the plugin isn't loaded and no floor appears, run `pnpm review:floor` yourself. The PR body carries no review guide. When the user asks for one while reviewing, run `/pr-review-guide`: it builds the **Review guide** as a private artifact for the pushed branch as it is now; run it again for a newer commit.
- **Review**: after opening the PR, run the `code-review` skill with the arguments `medium origin/main...HEAD` (effort level, then explicit target; see *Code review skill*) as an independent pass over the diff. Then run each read-only review whose trigger the PR matches:
  - **Architecture**<br>
    When the PR touches `src/`: `/react-webapp-architecture:review`, covering layer and FSD slice placement and design judgment calls.
  - **Security**<br>
    When the PR touches `src/`, the dependencies in `package.json` or `pnpm-lock.yaml`, `.github/workflows/` or `.github/actions/`, `.githooks/`, the root `scripts/`, `e2e/relay-server.mjs`, or the hooks, scripts and `settings.json` under `.claude/`: `/security-review` (built into Claude Code), covering this app's own threats, which CodeQL's generic rules don't model: untrusted input such as peer messages and loaded session files, secrets and permissions in workflows, shell commands in hooks and scripts. If it reports nothing within seconds, check in its transcript that it read a non-empty diff; if not, fetch `origin/main`, make sure the branch is pushed, and rerun it.
  - **Accessibility**<br>
    When the PR touches interactive `src/` UI or visual styling/DOM structure (ARIA roles, focus handling, dynamic content, new color-token pairings, or DOM/layout reordering): `/accessibility-review`, covering ARIA pattern appropriateness, focus-order sanity, live-region needs and contrast judgment calls (see ADR-008).
  - **Docs**<br>
    When the PR touches `docs/`, `README.md`, `AGENTS.md` or files under `.claude/skills/`, or changes module structure / `package.json` scripts: `/product-documentation:review` (defaults to the diff).

  Apply confirmed in-scope fixes, code and doc alike, as follow-up commits on the same
  branch; track pre-existing findings and follow-ups where the review's relay asks.
- **Code review skill**: medium by default and higher for anything touching `src/domain`, `adapters`, `src/application` (the former `/network` and `/state`); never low, which makes one pass over source hunks and skips tests and docs. Always pass the target: without it the skill picks its own diff command, and on a pushed branch `git diff @{upstream}...HEAD` is empty ([anthropics/claude-code#63048](https://github.com/anthropics/claude-code/issues/63048)). If it answers `(none)` or finds nothing within seconds, check in its transcript that it read a non-empty diff, and rerun with the target if not. The skill is built into Claude Code and is not versioned here.
- **Automated feedback**: before asking about the merge, read what GitHub itself says about the PR, wait until the checks have finished (CodeQL and the other bots comment only after a push), and treat each item as a review finding: fix it as a follow-up commit, or answer it with the reason. A green `ci-passed` does not mean there is nothing to read.
  ```sh
  gh pr checks <n> --watch                             # block until the checks have finished
  gh api repos/cfisch3r/estimate/pulls/<n>/comments   # inline comments, including bots
  gh pr view <n> --json reviews,comments               # review bodies and conversation
  gh api "repos/cfisch3r/estimate/code-scanning/alerts?pr=<n>&state=open"
  ```
- **Merge gate**: always ask the user whether they want to personally review the PR before merging — even after the automated review comes back clean (a review that read no diff is not a clean review) and the automated feedback has been read and answered. Never auto-merge without asking.
- **Tracking**: plain GitHub issues — the Developer names the one to work on next; see [Picking the next task](#picking-the-next-task). The `EstiMate Roadmap` GitHub Project board is being retired. Milestones are retired (closed `M0`–`M3` kept as history).

## Concept docs: domain vs. technical

Where a new doc goes, not what makes it good — the Definition of Good (scannable form,
diagram conventions, table/YAML structure, terminology, the proven-doc-elements
catalogue) lives entirely in the `product-documentation` plugin's
`.claude/skills/product-documentation/references/definition-of-good.md`, not here.

- **Domain concept docs** (`docs/domain/concepts/`) and the PRD (`docs/domain/prd.md`)
  describe what EstiMate does — process, information model, rules — independent of how
  it's built.
- **Technical concept/architecture docs** (`docs/technical/concepts/`) describe how the
  domain model is realized in code, and depend on it — never the reverse.

One project-specific reminder the plugin's rubric can't give on its own: a YAML info
model's or a table's field names must match the actual source identifiers (the real
type/const in `src/`), not an independently-invented label — "check before you write" is
general methodology the rubric already covers, but checking `src/` specifically only
makes sense inside this repo.
