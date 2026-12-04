# EstiMate documentation

`docs/domain/` and `docs/technical/` hold two different models of the same system, not two
depths of the same thing. **Domain** describes what EstiMate does — process, information
model, and rules — independent of how it's built. **Technical** describes how the domain
model is realized in code, and depends on it: every technical doc link points at a domain
doc or a sibling technical doc, never the reverse. [glossary.md](glossary.md) is shared
vocabulary used on both sides.

## Domain

| Doc | What it covers |
|---|---|
| [domain/prd.md](domain/prd.md) | Product requirements — problem, goals, non-goals, primary user & core flow, non-functional requirements, open questions, future phases. Links out to the four domain concepts below for process/model/rules/flow detail. |
| [domain/concepts/live-collaboration.md](domain/concepts/live-collaboration.md) | Domain concept: the Live and Manual mode processes, the Session/Item/Estimate/Participant/RosterEntry information model, the item lifecycle, and the rules (privacy before reveal, no mid-session mode switch, late join and reconnect land on the correct view, both modes are interchangeable at the report). |
| [domain/concepts/estimation-method.md](domain/concepts/estimation-method.md) | Domain concept: the three-point estimation process in three phases (enter with the entry guards; reveal with aggregate, confidence interval and outlier flag; finalize), the Estimate/AggregateResult/uncertainty-level information model, the estimate and final-result rules, and the bias-guard rules. |
| [domain/concepts/session-persistence.md](domain/concepts/session-persistence.md) | Domain concept: saving a session to a file and resuming it, the saved-session information model, and the rules (unsaved-changes warning, no running round in a saved session, load only before a mode starts, whole-or-nothing restore). |
| [domain/concepts/screen-flow.md](domain/concepts/screen-flow.md) | Domain concept: the screen-flow diagram and per-screen content table for Mode selection, Workspace, Join Session, Participant Estimate View, and Session Summary. |

## Technical

| Doc | What it covers |
|---|---|
| [technical/architecture.md](technical/architecture.md) | Technical architecture in arc42 form — goals and constraints, the context view, the layer and component building-block views, runtime and deployment pointers, crosscutting concepts, quality goals, risks and debt. |
| [technical/architecture-rules.md](technical/architecture-rules.md) | The architecture rules and what enforces each; reviews and the architecture plugin's standard use the same names. |
| [technical/pr-review-catalogue.md](technical/pr-review-catalogue.md) | The PR review catalogue: named categories of change (domain math, live-session state, wire contract, weakened guardrails, and so on), the minimum risk each carries and why each exists; its YAML block is read by `pnpm review:floor`. How the floor and the Review guide work is in the plugin's [manual](../.claude/skills/pr-review-guide/docs/README.md). |
| [technical/adr/001-live-collaboration-architecture.md](technical/adr/001-live-collaboration-architecture.md) | Accepted decision: peer-to-peer WebRTC for Live mode, with Manual mode as a first-class fallback. |
| [technical/adr/002-testing-strategy.md](technical/adr/002-testing-strategy.md) | Accepted decision: layered tests — unit + component, plus a thin Playwright e2e suite (see ADR-007) — see the doc's 2026-09-07 and 2026-09-30 updates. |
| [technical/adr/003-session-reliability-model.md](technical/adr/003-session-reliability-model.md) | Accepted decision: facilitator-authoritative round state, versioned rounds, a values-free submission roster pulled on (re)connect, acknowledged submissions, stable client identity, role-asymmetric link state. The design anchor for live-session reliability; its Implementation line tracks which elements have landed. |
| [technical/adr/004-feature-sliced-design-architecture.md](technical/adr/004-feature-sliced-design-architecture.md) | Accepted decision: Feature-Sliced Design (FSD) as the enforced architecture — the adopted layer set, the slice mapping, and the completed store-decomposition and advisory-metrics follow-ups. |
| [technical/adr/005-session-store-decomposition.md](technical/adr/005-session-store-decomposition.md) | Accepted decision: splitting `entities/session`'s monolithic store into three per-concern stores (session domain, live connection, round mechanics — navigation is out of scope, see ADR-006), with diagrams of the pre-decomposition and decomposed shapes and why round mechanics stays at the entities layer rather than moving into a features slice. The stores are now in `src/application/stores` (ADR-009). |
| [technical/adr/006-router-adoption.md](technical/adr/006-router-adoption.md) | Accepted decision: replace the hand-rolled `currentScreen`/`goToScreen` navigation state with `react-router`, resolving an FSD layer-direction conflict ADR-005 hit while planning the store decomposition. |
| [technical/adr/007-e2e-dual-mode-signaling.md](technical/adr/007-e2e-dual-mode-signaling.md) | Accepted decision: Playwright e2e tests for the peer transport, signaling via a locally self-hosted relay by default (blocking CI) and production Nostr relays in a separate nightly job. |
| [technical/adr/008-accessibility-testing-strategy.md](technical/adr/008-accessibility-testing-strategy.md) | Accepted decision: a three-layer automated accessibility stack (oxlint `jsx-a11y`, `jest-axe` component scans, real-browser `@axe-core/playwright` e2e scans), each riding an existing CI job, plus a deliberate, tracked `color-contrast` exclusion pending a Nocturne design-system token fix. |
| [technical/adr/009-architecture-style-fsd-vs-hexagonal-core.md](technical/adr/009-architecture-style-fsd-vs-hexagonal-core.md) | Accepted decision: keep FSD only for the UI and move the pure domain, the use cases and the transport/storage adapters into a hexagonal core with enforced inward-only dependencies, staged in three independently shippable steps; evidence from the 2026-10-05 architecture review. All stages are done (1, 2, 3a to 3d). |
| [technical/adr/010-spec-first-gherkin-specs.md](technical/adr/010-spec-first-gherkin-specs.md) | Accepted decision: a `specs/<concept>/<test level>/` tree of executable Gherkin specs (`playwright-bdd` for the `e2e` Test Level, `quickpickle` for the `domain` one since its 2026-11-13 update), dependency-cruiser rules keeping `e2e` driver code (shared driver code in `specs/shared/e2e/`) out of `src/` and `domain` driver code on `src/domain` only, and two asked-not-assumed workflow steps (an ephemeral implementation design artifact before branching, a failing spec before planning) replacing the retired GitHub-Project-board task-picking algorithm. |
| [technical/adr/011-integration-test-level.md](technical/adr/011-integration-test-level.md) | Accepted decision: an `integration` Test Level that drives each outbound adapter through its port on a real-browser harness page, with port drivers derived from the port types, a callback journal (planned with the first scenario that needs a port callback itself), browser-level fault injection only, and import rules for harness and driver code; it replaces ADR-010's deferred `protocol` Test Level. |
| [technical/adr/012-docs-website.md](technical/adr/012-docs-website.md) | Accepted decision: a VitePress docs site built from `docs/` and `specs/` in its own `site/` workspace package and published with GitHub Pages; spec pages generated from the `.feature` files, each spec's docs taken from the docs' own links, and a build that refuses a spec no doc links to. |
| [technical/concepts/collaboration-mode.md](technical/concepts/collaboration-mode.md) | Live mode technical concept, diagram-driven: the components, join flow, the participant estimate round, the facilitator reveal / retry-round flow, the snapshot pull on connect and reconnect, moving between items, the screen flow and the stores. Implements [domain/concepts/live-collaboration.md](domain/concepts/live-collaboration.md). |
| [technical/concepts/peer-transport.md](technical/concepts/peer-transport.md) | Peer transport technical concept: how live-session browsers reach each other over Trystero/WebRTC, the connection state machine and what the participant is told, why connections drop, the wire actions and the trust boundary. |
| [technical/concepts/connection-diagnosis.md](technical/concepts/connection-diagnosis.md) | Connection diagnosis technical concept: how each browser records its live-session connections into the diagnostics log, the ways into the `/diagnosis` report, the component view, a WebRTC attempt's lifecycle, and what each entry holds (never names, values or addresses). |
| [technical/concepts/session-persistence.md](technical/concepts/session-persistence.md) | Session persistence technical concept, diagram-driven: the saved session in the domain, the session-file port and its adapter, the save and open flows, the version-1 file format, the file name, the rejection codes and their sentences, and the specs. Implements [domain/concepts/session-persistence.md](domain/concepts/session-persistence.md). |
| [technical/concepts/estimation-engine.md](technical/concepts/estimation-engine.md) | Estimation engine technical concept: one aggregation function for both modes, the self-validating `Estimate` value type, bias guards and the tunable constants. Implements [domain/concepts/estimation-method.md](domain/concepts/estimation-method.md). |
| [technical/concepts/e2e-testing.md](technical/concepts/e2e-testing.md) | E2E testing technical concept, diagram-driven: the Playwright/fixture/signaling component wiring, the two dual-mode build-and-run flows, the fixture-role model, the spec-to-wire-action coverage map, and the spec-first Gherkin scenarios under `specs/` (ADR-010). |
| [technical/concepts/integration-testing.md](technical/concepts/integration-testing.md) | Integration testing technical concept, diagram-driven: the steps/driver/harness component wiring across the Node and browser sides, one step call and the run flow, how port drivers follow the ports (a session-returning port through a `JSHandle`), adding a port or a fault (the faults in use), the import rules, and how the Test Level runs. |
| [technical/runbook.md](technical/runbook.md) | Deployment & release runbook: the IONOS Deploy Now CD pipeline, the docs site's build and GitHub Pages deploy, secrets, troubleshooting, and versioning/release process. |

## Shared

| Doc | What it covers |
|---|---|
| [glossary.md](glossary.md) | The repo's vocabulary, with the words to avoid: structure (layer, type, aggregate, entity, value object, inbound/outbound adapter, port), Feature-Sliced Design (slice, segment, public API), review (floor, risk category, Review guide), testing (Test Level, data table, stereotype, harness page, port driver, docs site, concept folder), the story workflow (Developer, implementation design artifact, screen design, design handoff, Definition of Good, Stop hook), the domain concepts (session, facilitator, participant, item, round, roster, snapshot) and the live-session transport (peer transport, wire action, connection diagnosis). |

## Specs

Executable Gherkin specs under `../specs/<concept>/<test level>/` are the acceptance
criteria for domain behaviour (ADR-010) — each domain concept doc above links to the specs
that cover it, where any exist yet. Specs that check no domain rule, such as an adapter's, are
linked from their technical concept's "Specs" table instead. The docs site's build refuses
a spec no doc links to (ADR-012).

## Design references

Dated design snapshots, not living docs: each is a reference to build from, not production
code to copy. A later handoff can supersede part of an earlier one.

| Handoff | What it covers | Status |
|---|---|---|
| `design_handoff_estimate_app/` | The original clickable prototype: the whole flow and the Nocturne tokens | Entry flow superseded by `epic-0010-screen-design-review/` |
| `design_handoffs/design_handoff_session_view/` | Session View layout, sidebar navigation, reorderable items list | Superseded: the Session View became the Workspace |
| `design_handoffs/design_handoff_session_view_ux/` | Editable item description and a sizing pass on the Session View | Superseded: the Session View became the Workspace |
| `design_handoffs/design_handoffs_session_view_improvements/` | The Session View's estimate range bar and guard note banners | Superseded: the Session View became the Workspace |
| `design_handoffs/epic-0010-screen-design-review/` | Mode selection, the unified Workspace, participant estimating and facilitator reveal | Current |
| `design_handoffs/design_handoff_uncertainty_range/` | The phase picker and the guidance-aware range bar | Current |
| `design_handoffs/design_handoff_workspace_redesign/` | Workspace redesign: merged session card, grouped fields, item navigation | Current |
