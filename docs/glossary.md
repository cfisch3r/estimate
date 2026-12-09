# Glossary

The words we use for structure, review, the story workflow, testing, Feature-Sliced
Design, the domain concepts and the live-session transport in this repo, and what they mean
here. It is not a general dictionary: where a word has several meanings in the wider world
(layer, entity, model), this page says which one we use. When you meet a new word in a
discussion or a doc, add it here instead of guessing.

## Structure

| Term | Meaning in this repo | Avoid |
|---|---|---|
| **Layer** | A horizontal level of the code in which dependencies point only one way: UI, application, domain, adapters. | "lane"; "layer" for a Test Level; plain "layer" for an FSD layer |
| **Domain** | The innermost layer: pure rules and types, with no React, no I/O and no packages. | |
| **Application layer** | The use cases, the state stores and the ports, in `src/application/`. | |
| **Adapter** | Code that connects the application to something outside it, in `src/adapters/`. | |
| **Inbound adapter** | An adapter that calls into the application, such as an incoming peer message. It needs no port. | "driving adapter" |
| **Outbound adapter** | An adapter the application calls out to, such as the peer transport or storage. It implements a port. | "driven adapter" |
| **Port** | An interface owned by the application layer and implemented by an outbound adapter. | "port" for an interface inside the application (say handle) |
| **Handle** | An interface the application passes between its own parts; it implements nothing outside. | "port" |
| **Live link** | The one open live peer session and what both roles do with it the same way. | "live-session controller" |
| **Role component** | One role's side of a live session, built on the live link: facilitator role or participant role. | |
| **Composition time** | The moment the app is wired together: where each port gets its adapter. Not runtime logic. | |
| **Use case** | One user or peer intent run end to end (submit, reveal, retry, finalize, join, leave). | |
| **State store** | A Zustand store holding the current in-process state (session, round, connection). | |
| **Store action vs use case** | The test: code reaching outside one store is a use case; otherwise a store action. | |
| **Layer view** / **component view** | ADR-009's two kinds of diagram: layers and their dependencies, and the boxes inside each layer. | |
| **Lane** | Only the name of a Mermaid subgraph in our diagram convention. | "lane" for any part of the architecture |
| **Type** | A TypeScript type or interface in the code. | "shape", "model" (FSD's `model` segment is exempt) |
| **Aggregate** | A cluster of data changed together as one unit, with one root: here the session. | |
| **Entity** | In the DDD sense: something with its own identity that changes over time, such as an item or a round. | "entity" for the folder `src/entities` (say FSD entities layer) |
| **Value object** | A value with no identity, compared by content and validated on creation, such as `Estimate`. | |

Details that don't fit a cell:

- **Layer**<br>
  The layers are those of the target architecture
  ([ADR-009](technical/adr/009-architecture-style-fsd-vs-hexagonal-core.md)). Say **FSD
  layer** when you mean one of Feature-Sliced Design's (`app`, `pages`, `widgets`,
  `features`, `entities`, `shared`;
  [ADR-004](technical/adr/004-feature-sliced-design-architecture.md)). "Lane" names only a
  Mermaid subgraph, and a Test Level (see Testing) is not a layer.
- **Domain**<br>
  Lives in `src/domain/` and also holds the state-transition rules the stores call.
  dependency-cruiser enforces that it imports nothing outside itself, and oxlint bans the
  I/O globals.
- **Application layer**<br>
  dependency-cruiser keeps it from importing the UI's FSD layers, the adapters, the router
  (`react-router`) and the transport library (Trystero); React and Zustand are allowed. It
  owns the ports. Unlike textbook hexagonal architecture it is not stateless (ADR-009,
  "Where state lives").
- **Adapter**<br>
  The folders are `network/`, `storage/`, `file/` and `clipboard/`; dependency-cruiser keeps
  them free of React, Zustand and the UI layers.
- **Port**<br>
  Ports exist only at external boundaries. The peer transport, participant-identity,
  file-download, session-file, diagnostics-log and clipboard ports
  (`src/application/ports/outbound/`) are each implemented by an outbound adapter; the
  React contexts that hand five of them to the use cases sit next to that folder, in
  `src/application/ports/`.
- **Handle**<br>
  `LiveSessionApi` (`link`, `facilitator`, `participant`;
  `useCases/liveSessionContext.ts`) is how the use-case hooks reach the live link and
  the two role components. The composition root creates them and fills a React context,
  and the hooks read it through `useLiveSession`, because a hook cannot import an object
  that only exists at runtime.
- **Live link**<br>
  In `src/application/useCases`. Framework-free, with the transport passed in, so it is
  tested with a fake transport. It replaced the former single live-session controller.
  What it does:
  [collaboration-mode](technical/concepts/collaboration-mode.md#component-responsibilities).
- **Role component**<br>
  In `src/application/useCases`. Not a role's session (`FacilitatorSession`, `ParticipantSession`),
  which the role components open. What each does:
  [collaboration-mode](technical/concepts/collaboration-mode.md#component-responsibilities).
- **Use case**<br>
  Straight-line code: read state, call a domain decision, write state, trigger an effect.
  Rules belong in pure domain functions.
- **State store**<br>
  Its actions only change that store's own state, usually by calling a pure domain rule
  (`set(state => rule(state, input))`).
- **Store action vs use case**<br>
  Reaching outside means reading or writing another store, calling a port, or triggering
  an effect (network, id generation). Stores do not reach into each other; the one
  sanctioned exception is the round store reading the session's items and active item
  and writing items through `patchItem` (ADR-005), marked by an `architecture-exception`
  comment in `stores/round.ts`. The UI may call a few trivial field setters on the store
  directly; everything else goes through a use case.
- **Lane**<br>
  The convention is the `product-documentation` plugin's
  (`.claude/skills/product-documentation/references/definition-of-good.md`).
- **Aggregate**<br>
  The session aggregate contains the items, the rounds, the submissions and the final
  results. The connection state, the participant identity and the connection diagnosis
  are outside it.

## Review

The words for judging how closely a change needs to be read ([pr-review-catalogue.md](technical/pr-review-catalogue.md), and the Review guide plugin's [manual](../.claude/skills/pr-review-guide/docs/README.md)).

| Term | Meaning in this repo | Avoid |
|---|---|---|
| **PR review catalogue** | The doc listing the risk categories, their path patterns and diff checks; it sets the floor. | "review risk catalogue", "risk catalogue" |
| **Risk category** | A named kind of change in the catalogue, such as `wire-contract`, with a minimum risk level. | "category", "tag" |
| **Floor** | The minimum risk a change gets from the catalogue's path patterns and diff checks. | "baseline" |
| **Diff check** | A fixed, deterministic check on a diff's content that a path pattern cannot express. | "heuristic", "signal" |
| **Signal** | Evidence gathered for the risk reviewer (git history, changed-line coverage, dependency diff). | "diff check" |
| **Hot spot** | A place in a diff, named by file and line, that needs a reader's judgment. | |
| **Verdict** | How sure the risk reviewer is that a hot spot is wrong. | |
| **Responsibility** | One sentence from the risk reviewer on what a changed source file is for in the app. | |
| **Review guide** | A page built on request while reviewing a branch, published as a private artifact. | "summary" |

Details that don't fit a cell:

- **Risk category**<br>
  A file can belong to several.
- **Floor**<br>
  A reviewer or an agent may raise the risk above it and never lower it.
- **Diff check**<br>
  For example, a coverage threshold went down. It can set the floor.
- **Signal**<br>
  The risk reviewer is the `pr-review-guide:reviewer` agent. A signal may be missing, and
  it never sets a category or the floor.
- **Hot spot**<br>
  Each one has a headline, what the change is and what makes it a hot spot, the rule it is
  judged against, its verdict, how it fails, the tests that cover it, a proposed action,
  and the facts the signals say about it.
- **Verdict**<br>
  One of defect suspected, reasoning to verify, or risk accepted. It tells a reader
  whether a hot spot is an alarm or a pointer.
- **Responsibility**<br>
  Independent of the change. The Review guide shows it in the file's card on the
  changeset map.
- **Review guide**<br>
  It shows the risk and categories, the hot spots, what can be skimmed and what could not
  be verified, with the changeset map marked with the hot spots, the skim-only files and
  the responsibilities.

## Story workflow

The words for the steps between picking an issue and planning it ([ADR-010](technical/adr/010-spec-first-gherkin-specs.md), AGENTS.md's "Picking the next task").

| Term | Meaning in this repo | Avoid |
|---|---|---|
| **Developer** | The repo's maintainer, who names the next issue and decides each merge. | the maintainer's name |
| **Implementation design artifact** | An optional, ephemeral artifact before branching, showing how the change is built in code. | "design artifact" alone (reads as a screen design) |
| **Screen design** | A mockup of new or changed UI states, offered only when a story has new UI. | "design artifact" |
| **Design handoff** | A committed design reference: screens and flows to build from, not production code to copy. | |
| **Definition of Good** | The `product-documentation` plugin's standard for a doc's form, shared by its reviewers. | |
| **Stop hook** | The Claude Code hook that runs the fast checks when an agent finishes a turn. | |

Details that don't fit a cell:

- **Implementation design artifact**<br>
  The first optional step after the go-ahead. A private artifact showing the layers and
  files the change touches, type and wire-contract changes, the data flow, and the test
  plan. Never committed; anything worth keeping is folded into the permanent docs once
  the story ships.
- **Screen design**<br>
  Published and kept like the implementation design artifact, but separate from it. A
  design handoff that covers the screen takes precedence.
- **Design handoff**<br>
  The folders are `design_handoff_estimate_app/` and `design_handoffs/`, listed in
  [docs/README.md](README.md#design-references). A later handoff can supersede part of an
  earlier one.
- **Definition of Good**<br>
  In `.claude/skills/product-documentation/references/definition-of-good.md`.
- **Stop hook**<br>
  `.claude/hooks/stop-checks.sh`, whose header lists the checks it runs and the smaller set for a
  docs-only change.

## Testing

The words for executable specs ([ADR-010](technical/adr/010-spec-first-gherkin-specs.md), [ADR-011](technical/adr/011-integration-test-level.md)).

| Term | Meaning in this repo | Avoid |
|---|---|---|
| **Test Level** | What kind of thing a Gherkin scenario drives: `e2e`, `integration` or `domain`. | "layer" (collides with the architecture and FSD layers) |
| **`@fail` tag** | Marks a spec written to fail before its implementation: green while failing, red once passing. | |
| **Data table** | The table under a Gherkin step, always starting with a header row naming its columns. | |
| **Stereotype** | A named, valid default record for test data ("an estimated item"). | "fixture" (Playwright's word for its injected objects) |
| **Harness page** | The `integration` Test Level's test-only page that installs the real adapters on `window.__harness`. | "harness" alone for its dev server (say harness server) |
| **Port driver** | The Node-side object an `integration` step calls instead of `page.evaluate`, one per port. | "driver layer" (collides with layer) |
| **Docs site** | The website built from `docs/` and `specs/` and published with GitHub Pages. | "docs website" |
| **Concept folder** | The first folder under `specs/`, one per feature area (for example `live-session`). | |

Details that don't fit a cell:

- **Test Level**<br>
  `e2e` drives the real UI in real browsers; `integration` drives an outbound adapter
  through its port, on a real-browser harness page
  ([ADR-011](technical/adr/011-integration-test-level.md)); `domain` calls the pure domain
  directly. A Test Level is the second folder under `specs/`. Each has its own runner
  setup and driver code; there is no shared DSL across them.
- **`@fail` tag**<br>
  Used at every Test Level. The change that implements the spec removes the tag, and CI
  refuses it (`pnpm specs:no-pending`), so a PR can't merge with it.
- **Data table**<br>
  The header row is there even with one column (`| item |`), so the step code reads rows by
  column name (`hashes()`) and the docs site can show the first row as the header.
- **Stereotype**<br>
  A scenario overrides it only where it depends on a value. Lives in the concept folder
  (`specs/<concept>/stereotypes.ts`), where any of the concept's Test Levels can use it.
  Not the UML «stereotype» of the diagrams.
- **Harness page**<br>
  In `specs/shared/integration/harness/`, one `window.__harness` entry per port, for the
  port drivers to call.
- **Port driver**<br>
  Its type is derived from the port type: `Remote<Port>` in
  `specs/shared/integration/remote.ts`. For an object that stays in the page, such as the
  session `JoinSession`'s `asFacilitator` or `asParticipant` returns, the driver wraps a
  `JSHandle` (`remoteHandle()`), and that object's `on…` callbacks, which stay in the page,
  are driven by `listenersOf()`.
- **Docs site**<br>
  Built by the `site/` workspace package
  ([ADR-012](technical/adr/012-docs-website.md)); its spec pages are generated from the
  `.feature` files.
- **Concept folder**<br>
  Its name needn't match a concept doc's: a spec belongs to the docs that link to it,
  from the rule it checks or from a technical concept's "Specs" table, and every spec is
  linked from at least one doc. The one exception is `specs/shared/`, which holds driver
  code every concept uses, not a feature area.

## Feature-Sliced Design

These words belong to FSD only. They do not describe the target layers above.

| Term | Meaning | Avoid |
|---|---|---|
| **Slice** | A folder inside an FSD layer that groups one business concept (for example `entities/estimate`). | |
| **Segment** | A purpose-named folder inside a slice: `model`, `api`, `lib`, `ui`. | "model" for the DDD domain model |
| **Public API** | The barrel file (`index.ts`) of a slice; the only thing other slices may import. | |

Accepted ADRs are history and are not rewritten:
[ADR-004](technical/adr/004-feature-sliced-design-architecture.md) and ADR-005 use "slice"
and "shape" in their own sense, and ADR-004, ADR-005, ADR-008 and ADR-009 say
"single-user" for Manual mode.

## Domain concepts

| Term | Meaning | Avoid |
|---|---|---|
| **Session** | One estimation meeting, in Live or Manual mode. | |
| **Session name** | What a session is called; never blank. A new session is named after the day it starts, as in "Session 9 Dec 2026". | "title" (an item has a title) |
| **Facilitator** | The person who runs a session: adds items, reveals rounds and finalizes results. | |
| **Participant** | A person who joins a Live-mode session and submits their own estimates. No account. | "peer" (a peer is a connection) |
| **Item** | One thing to estimate in a session, with a title, description, notes and final result. | |
| **Estimate** | One person's three-point estimate for an item: best, likely and worst case. | |
| **Final result** | The `AggregateResult` an item keeps once finalized. | |
| **Workspace** | The one working screen both modes land on: the item list and the estimation widget. | "Session View" (the screen it replaced) |
| **Saved session** | What a save keeps of a session: name, unit and items with final results. | "session file" for the value |
| **Live mode** | Participants submit their own estimates from their own devices, peer to peer. | "Mode A", "collaborative mode" |
| **Manual mode** | The facilitator alone types in the agreed values. | "Mode B", "single-user mode" |
| **Round** | One pass of everyone estimating one item; the facilitator can retry it. | |
| **Submission** | One participant's estimate for the current round. | |
| **Roster** | The values-free list of who has submitted, sent in the snapshot. | |
| **Snapshot** | A derived, read-only copy of the facilitator's round state that participants hold. | |
| **AggregateResult** | The group range three-point estimation produces for an item: min, expected, ci90, max. | "aggregate" (a different concept, see Structure) |
| **Uncertainty level** | One of 5 Cone-of-Uncertainty phases a participant selects per item, for guidance only. | |
| **Guidance ceiling** | The worst case an uncertainty level suggests at least. | |
| **Bias guard** | A check that nudges against a known estimation trap. It never blocks submitting or finalizing. | |

Details that don't fit a cell:

- **Estimate**<br>
  A value object made only by `createEstimate`, which enforces best ≤ likely ≤ worst. In
  Manual mode the facilitator's own.
- **Final result**<br>
  Aggregated from the round's estimates or read from a file; it is accepted only when every
  `AggregateResult` constraint holds
  ([estimation-method](domain/concepts/estimation-method.md)).
- **Saved session**<br>
  Never a running round. A value object made only by `createSavedSession` (untrusted input
  such as a file) or `savedSessionOf` (the session itself)
  ([session-persistence](domain/concepts/session-persistence.md)). The session file is how
  it is written down.
- **Live mode** and **Manual mode**<br>
  The mode-selection buttons read "Start collaborative estimation" and "Start single-user
  mode" ([live-collaboration](domain/concepts/live-collaboration.md)).
- **Submission**<br>
  It counts once the facilitator's roster shows it; until then the participant sees it as
  sending or not delivered.
- **Roster**<br>
  See [ADR-003](technical/adr/003-session-reliability-model.md).
- **Snapshot**<br>
  Applied via `applyRoundSnapshot` to a `LiveRound`. The facilitator stays the authority.
- **AggregateResult**<br>
  Matches the `AggregateResult` type in `src/domain/estimate/types.ts`
  ([estimation-method](domain/concepts/estimation-method.md)). Unrelated to the
  **Aggregate** entry despite the shared prefix.
- **Uncertainty level**<br>
  Selected per item, per view, and never synced
  ([estimation-method](domain/concepts/estimation-method.md)).
- **Guidance ceiling**<br>
  Best case × the level's high multiplier ÷ its low multiplier. A worst case below it gets
  the narrow-range nudge, one at or above it a calm confirmation
  ([estimation-method](domain/concepts/estimation-method.md)).
- **Bias guard**<br>
  The four are the symmetric-range nudge, the rounding suggestion, the narrow-range nudge
  and the outlier flag ([estimation-method](domain/concepts/estimation-method.md)).

## Live-session transport

The words for how the browsers of a live session reach each other and how that is
diagnosed. All of it is outside the session aggregate.

| Term | Meaning | Avoid |
|---|---|---|
| **Peer transport** | How the browsers of a live session reach each other over the WebRTC mesh, and what they may send. | |
| **Wire action** | One kind of message the peers exchange: `syncState`, `announce`, `submitEstimate`, `requestSnapshot`. | |
| **Connection state** | The status of the peer link. It describes the link, not the estimate. | |
| **Participant identity** | A participant's stable client id. | |
| **Role's session** | The live session a client holds, shaped for its role. | "transport session" |
| **Facilitator's peer** | The peer a participant's session treats as the facilitator. | "facilitator" for the connection |
| **Connection diagnosis** | What a browser records about its live-session connections, shown at `/diagnosis`. | |
| **Diagnostics log** | Where the connection diagnosis keeps its entries: the `DiagnosticsLog` port. | "diagnosis log", "recording" |
| **Attempt** | One WebRTC connection between two peers, counted once it has the other side's session description. | |
| **Room error** | A failure the transport library reports for a live session's room. | |
| **Join failure** | The room errors that mark a live session `disconnected`. | "join error" (except the `join-error` entry) |

Details that don't fit a cell:

- **Peer transport**<br>
  Covers the connection states, the wire actions and the trust boundary
  ([peer-transport](technical/concepts/peer-transport.md)).
- **Wire action**<br>
  A request goes to one peer and is answered; a message is broadcast
  ([peer-transport](technical/concepts/peer-transport.md#wire-actions)).
- **Role's session**<br>
  `FacilitatorSession` or `ParticipantSession`. The facilitator's session sends snapshots,
  takes estimates and answers snapshot requests; a participant's session sends estimates
  and snapshot requests to the facilitator and takes only the facilitator's snapshots.
- **Facilitator's peer**<br>
  The first connected peer that announced the facilitator's participant id. Say "peer" for
  a connection, "participant" for a person.
- **Connection diagnosis**<br>
  The feature, whose report a tester sends to the Developer. Holds no names, values or
  addresses ([connection-diagnosis](technical/concepts/connection-diagnosis.md)).
- **Diagnostics log**<br>
  Implemented in browser storage with one key per tab.
- **Attempt**<br>
  Numbered per tab in the connection diagnosis, not tied to a peer id.
- **Room error**<br>
  A relay unreachable, a link to one peer not built, a wrong room password, and others.
  Recorded in the connection diagnosis
  ([peer-transport](technical/concepts/peer-transport.md#connection-state-machine)).
- **Join failure**<br>
  A link to a peer that couldn't be built, a room password that didn't match, a failed
  handshake. Every other room error is only recorded. The `join-error` diagnosis entry
  records one.

## Working rule

- **Use their term**<br>
  Use the other person's term when they have one. Say a new word only after defining it
  here or inline on first use.
- **Qualify double meanings**<br>
  If a word means two things (layer, entity, model), qualify it: "FSD layer", "FSD
  entities layer".
