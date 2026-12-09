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
| [domain/prd.md](domain/prd.md) | Product requirements: problem, goals, non-goals, core flow, NFRs, open questions, future phases. |
| [domain/concepts/live-collaboration.md](domain/concepts/live-collaboration.md) | Live and Manual mode: process, information model, item lifecycle and rules. |
| [domain/concepts/estimation-method.md](domain/concepts/estimation-method.md) | Three-point estimation: enter, reveal, finalize; the estimate, final-result and bias-guard rules. |
| [domain/concepts/session-persistence.md](domain/concepts/session-persistence.md) | Saving a session to a file and resuming it, with its rules. |
| [domain/concepts/screen-flow.md](domain/concepts/screen-flow.md) | The screen-flow diagram and what each screen shows. |

## Technical

Every ADR listed is an accepted decision.

| Doc | What it covers |
|---|---|
| [technical/architecture.md](technical/architecture.md) | Technical architecture in arc42 form: context, layers, components, quality goals, risks. |
| [technical/architecture-rules.md](technical/architecture-rules.md) | The architecture rules and what enforces each, by the names reviews use. |
| [technical/pr-review-catalogue.md](technical/pr-review-catalogue.md) | The categories of change, the minimum review risk each carries, and why. |
| [technical/adr/001-live-collaboration-architecture.md](technical/adr/001-live-collaboration-architecture.md) | Peer-to-peer WebRTC for Live mode, with Manual mode as a first-class fallback. |
| [technical/adr/002-testing-strategy.md](technical/adr/002-testing-strategy.md) | Layered tests: unit and component, plus a thin Playwright e2e suite. |
| [technical/adr/003-session-reliability-model.md](technical/adr/003-session-reliability-model.md) | Facilitator-authoritative rounds, values-free roster, acknowledged submissions, stable client identity. |
| [technical/adr/004-feature-sliced-design-architecture.md](technical/adr/004-feature-sliced-design-architecture.md) | Feature-Sliced Design (FSD) as the enforced architecture: layer set and slice mapping. |
| [technical/adr/005-session-store-decomposition.md](technical/adr/005-session-store-decomposition.md) | Splitting the monolithic session store into three per-concern stores. |
| [technical/adr/006-router-adoption.md](technical/adr/006-router-adoption.md) | `react-router` replaces the hand-rolled navigation state. |
| [technical/adr/007-e2e-dual-mode-signaling.md](technical/adr/007-e2e-dual-mode-signaling.md) | Playwright e2e for the peer transport: local relay in CI, public relays nightly. |
| [technical/adr/008-accessibility-testing-strategy.md](technical/adr/008-accessibility-testing-strategy.md) | Three automated accessibility checks, plus a tracked `color-contrast` exclusion. |
| [technical/adr/009-architecture-style-fsd-vs-hexagonal-core.md](technical/adr/009-architecture-style-fsd-vs-hexagonal-core.md) | FSD for the UI only; a hexagonal core for domain, use cases and adapters. |
| [technical/adr/010-spec-first-gherkin-specs.md](technical/adr/010-spec-first-gherkin-specs.md) | Executable Gherkin specs per concept and Test Level, and two asked-not-assumed workflow steps. |
| [technical/adr/011-integration-test-level.md](technical/adr/011-integration-test-level.md) | An `integration` Test Level driving each outbound adapter through its port. |
| [technical/adr/012-docs-website.md](technical/adr/012-docs-website.md) | A VitePress docs site from `docs/` and `specs/`, published with GitHub Pages. |
| [technical/adr/013-live-round-state-by-role.md](technical/adr/013-live-round-state-by-role.md) | Proposed: where a live round's state lives once it leaves `Item`, one store per role or in the session store. |
| [technical/concepts/collaboration-mode.md](technical/concepts/collaboration-mode.md) | How Live mode is built: components, join, round, reveal, snapshot pull, stores. |
| [technical/concepts/peer-transport.md](technical/concepts/peer-transport.md) | How live-session browsers reach each other: connection states, wire actions, trust boundary. |
| [technical/concepts/connection-diagnosis.md](technical/concepts/connection-diagnosis.md) | How each browser records its live-session connections for the `/diagnosis` report. |
| [technical/concepts/session-persistence.md](technical/concepts/session-persistence.md) | How saving and opening a session file is built: port, adapter, file format. |
| [technical/concepts/estimation-engine.md](technical/concepts/estimation-engine.md) | One aggregation function for both modes, the `Estimate` value type, bias guards. |
| [technical/concepts/e2e-testing.md](technical/concepts/e2e-testing.md) | How the e2e tests are wired and run, and the spec-first Gherkin scenarios. |
| [technical/concepts/integration-testing.md](technical/concepts/integration-testing.md) | How the integration Test Level is wired: steps, port drivers, harness page, faults. |
| [technical/runbook.md](technical/runbook.md) | Deployment and release: the CD pipeline, the docs site deploy, secrets, versioning. |

Notes on the technical docs:

- **PR review catalogue**<br>
  Its YAML block is read by `pnpm review:floor`. How the floor and the Review guide work
  is in the `pr-review-guide` plugin's
  [manual](../.claude/skills/pr-review-guide/docs/README.md).
- **ADR-003**<br>
  The design anchor for live-session reliability; its Implementation line tracks which
  elements have landed.
- **ADR-005**<br>
  The stores it introduced are now in `src/application/stores` (ADR-009).
- **ADR-009**<br>
  All its stages are done (1, 2, 3a to 3d).
- **ADR-010**<br>
  Its workflow steps replace the task-picking algorithm of the GitHub Project board, which
  is being retired. Shared `e2e` driver code lives in `specs/shared/e2e/`.
- **ADR-011**<br>
  It replaces ADR-010's deferred `protocol` Test Level.
- **Concept docs implementing a domain doc**<br>
  `collaboration-mode.md` implements
  [live-collaboration.md](domain/concepts/live-collaboration.md); the technical
  `session-persistence.md` implements
  [session-persistence.md](domain/concepts/session-persistence.md); `estimation-engine.md`
  implements [estimation-method.md](domain/concepts/estimation-method.md).

## Shared

| Doc | What it covers |
|---|---|
| [glossary.md](glossary.md) | The repo's vocabulary by area, with the words to avoid. |

## Specs

Executable Gherkin specs under `../specs/<concept>/<test level>/` are the acceptance
criteria for domain behaviour (ADR-010) — each domain concept doc above links to the specs
that cover it, where any exist yet. Specs that check no domain rule, such as an adapter's, are
linked from their technical concept's "Specs" table instead. The docs site's build refuses
a spec no doc links to (ADR-012).

## Design references

Dated design snapshots, not living docs: each is a reference to build from, not production
code to copy. A later handoff can supersede part of an earlier one. Fidelity comes from each
handoff's own README: high means build to it exactly, low means take the structure and the
styling from Nocturne.

| Handoff | What it covers | Fidelity | Status |
|---|---|---|---|
| `design_handoff_estimate_app/` | The original clickable prototype: the whole flow, Nocturne tokens | High (visual) | Entry, participant estimating and facilitator reveal flows superseded by `epic-0010-screen-design-review/` |
| `design_handoffs/design_handoff_session_view/` | Session View layout, sidebar navigation, reorderable items list | High | Superseded: the Session View became the Workspace |
| `design_handoffs/design_handoff_session_view_ux/` | Editable item description, a sizing pass on the Session View | Low (wireframe) | Superseded: the Session View became the Workspace |
| `design_handoffs/design_handoffs_session_view_improvements/` | The Session View's estimate range bar and guard note banners | High | Superseded: the Session View became the Workspace |
| `design_handoffs/epic-0010-screen-design-review/` | Mode selection, the Workspace, participant estimating, facilitator reveal | High (visual) | Current |
| `design_handoffs/design_handoff_uncertainty_range/` | The phase picker and the guidance-aware range bar | High; see its known deviations | Current |
| `design_handoffs/design_handoff_workspace_redesign/` | Workspace redesign: merged session card, grouped fields, item navigation | Low (wireframe); styling from Nocturne | Current |
