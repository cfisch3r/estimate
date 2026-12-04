# Glossary

The words we use for architecture, review, testing, the story workflow and the domain
concepts in this repo, and what they mean here. It is not a general dictionary: where a
word has several meanings in the wider world (layer, entity, model), this page says which
one we use. When you meet a new word in a discussion or a doc, add it here instead of
guessing.

## Structure

| Term | Meaning in this repo | Avoid |
|---|---|---|
| **Layer** | A horizontal level of the code in which dependencies point only one way. In the target architecture ([ADR-009](technical/adr/009-architecture-style-fsd-vs-hexagonal-core.md)): UI, application, domain, adapters. Say **FSD layer** when you mean one of Feature-Sliced Design's (`app`, `pages`, `widgets`, `features`, `entities`, `shared`; [ADR-004](technical/adr/004-feature-sliced-design-architecture.md)). | "lane" (except for a Mermaid subgraph, see below); "layer" for a Test Level (see Testing) |
| **Domain** | The innermost layer: pure rules and types, with no React, no I/O and no packages. Lives in `src/domain/` (ADR-009 stage 1); since stage 3b-1 it also holds the state-transition rules the stores call; the rule that it imports nothing outside itself is enforced by dependency-cruiser (the I/O globals ban by oxlint). | |
| **Application layer** | The use cases and the state stores. Lives in `src/application/` (ADR-009 stage 3a); dependency-cruiser lets it import only the domain and itself. It owns the ports. Not stateless, unlike textbook hexagonal architecture (ADR-009, "Where state lives"). | |
| **Adapter** | Code that connects the application to something outside it. Lives in `src/adapters/` (`network/`, `storage/`, `file/`, `clipboard/`; ADR-009 stage 2); dependency-cruiser keeps it free of React, Zustand and the UI layers. | |
| **Inbound adapter** | An adapter that calls into the application, such as an incoming peer message. It needs no port. | "driving adapter" |
| **Outbound adapter** | An adapter the application calls out to, such as the peer transport or storage. It implements a port. | "driven adapter" |
| **Port** | An interface owned by the application layer and implemented by an outbound adapter. Ports exist only at external boundaries. Details below the table. | "port" for an interface between two parts of the application (see Handle) |
| **Handle** | An interface the application passes between its own parts. Unlike a port it implements nothing outside the application. Details below the table. | "port" |
| **Live link** | The one open live peer session and what both roles do the same way with it, in `src/application/useCases`. Framework-free, with the transport passed in, so it is tested with a fake transport. What it does: [collaboration-mode](technical/concepts/collaboration-mode.md#component-responsibilities) | "live-session controller" (the former single object) |
| **Role component** | One role's side of a live session, built on the live link: the **facilitator role** and the **participant role**, in `src/application/useCases`. Not the port's role sessions (`FacilitatorSession`, `ParticipantSession`), which they open. What each does: [collaboration-mode](technical/concepts/collaboration-mode.md#component-responsibilities) | |
| **Composition time** | The moment the app is wired together (ADR-009): the place that picks which adapter implements which port. Not runtime logic. | |
| **Use case** | One user or peer intent run end to end (submit, reveal, retry, finalize, join, leave). Straight-line code: read state, call a domain decision, write state, trigger an effect. Rules belong in pure domain functions. | |
| **State store** | A Zustand store that holds the current in-process state (session, round, connection). Its actions only change that store's own state, usually by calling a pure domain rule (`set(state => rule(state, input))`). | |
| **Store action vs use case** | The test: does the code reach outside one store (another store, a port, an effect)? If it does, it is a use case; if it only transforms its own store's state, it is a store action that calls a domain rule. One sanctioned exception: the round store's `patchItem` access. Details below the table. | |
| **Layer view** / **component view** | The two kinds of diagram in ADR-009: layers and their dependencies, and the boxes inside each layer. | |
| **Lane** | Only the name of a Mermaid subgraph in our diagram convention (`.claude/skills/product-documentation/references/definition-of-good.md`). Never used for architecture itself. | |

Details that don't fit a cell:

- **Port**<br>
  The peer transport, participant-identity, file-download, session-file, diagnostics-log
  and clipboard ports (`src/application/ports/outbound/`) are each implemented by an
  outbound adapter; the React contexts that hand five of them to the use cases sit next
  to that folder, in `src/application/ports/`.
- **Handle**<br>
  `LiveSessionApi` (`link`, `facilitator`, `participant`;
  `useCases/liveSessionContext.ts`) is how the use-case hooks reach the live link and
  the two role components. The composition root creates them and fills a React context,
  and the hooks read it through `useLiveSession`, because a hook cannot import an object
  that only exists at runtime.
- **Store action vs use case**<br>
  Reaching outside means reading or writing another store, calling a port, or triggering
  an effect (network, id generation). Stores do not reach into each other; the one
  sanctioned exception is the round store reading the session's items and active item
  and writing items through `patchItem` (ADR-005), marked by an `architecture-exception`
  comment in `stores/round.ts`. The UI may call a few trivial field setters on the store
  directly; everything else goes through a use case.

## Review

The words for judging how closely a change needs to be read ([pr-review-catalogue.md](technical/pr-review-catalogue.md), and the Review guide plugin's [manual](../.claude/skills/pr-review-guide/docs/README.md)).

| Term | Meaning in this repo | Avoid |
|---|---|---|
| **PR review catalogue** | The doc that lists the risk categories, their path patterns and diff checks, and so sets the floor ([pr-review-catalogue.md](technical/pr-review-catalogue.md)). | "review risk catalogue", "risk catalogue" |
| **Risk category** | A named kind of change in the PR review catalogue, such as `wire-contract` or `domain-math`, with a minimum risk level. A file can belong to several. | "category", "tag" |
| **Floor** | The minimum risk a change gets from the catalogue's path patterns and diff checks. A reviewer or an agent may raise the risk above it and never lower it. | "baseline" |
| **Diff check** | A fixed, deterministic check on the content of a diff that a path pattern cannot express (for example, a coverage threshold went down). It can set the floor. | "heuristic", "signal" |
| **Signal** | Evidence gathered for the risk reviewer (`pr-review-guide:reviewer`) (git history, changed-line coverage, dependency diff). It may be missing and never sets a category or the floor. | "diff check" |
| **Hot spot** | A place in a diff, named by file and line, that needs a reader's judgment: a headline, what the change is and what makes it a hot spot, its verdict, how it fails, the tests that cover it, a proposed action, and the facts the signals say about it. | |
| **Verdict** | How sure the risk reviewer is that a hot spot is wrong: defect suspected, reasoning to verify, or risk accepted. It tells a reader whether a hot spot is an alarm or a pointer. | |
| **Responsibility** | One sentence from the risk reviewer on what a changed source file is for in the app, independent of the change. The Review guide shows it in the file's card on the changeset map. | |
| **Review guide** | A page built on request while reviewing a branch and published as a private artifact: the risk and categories, the hot spots, what can be skimmed, and what could not be verified, with the changeset map marked with the hot spots, the skim-only files and the responsibilities. | "summary" |

## Story workflow

The words for the steps between picking an issue and planning it ([ADR-010](technical/adr/010-spec-first-gherkin-specs.md), AGENTS.md's "Picking the next task").

| Term | Meaning in this repo | Avoid |
|---|---|---|
| **Implementation design artifact** | The optional first step after the go-ahead, before branching: a private, ephemeral artifact showing how the change is built in code — the layers and files it touches, type and wire-contract changes, the data flow, and the test plan. Never committed; anything worth keeping is folded into the permanent docs once the story ships. | "design artifact" alone (reads as a screen design) |
| **Screen design** | A mockup of new or changed UI states, published and kept like the implementation design artifact. Separate from it, and offered only when a story has new UI. A design handoff that covers the screen takes precedence. | "design artifact" |
| **Design handoff** | A committed design reference from the design system's side (`design_handoff_estimate_app/`, `design_handoffs/`): screens and flows to build from, not production code to copy. A later handoff can supersede part of an earlier one. | |

## Testing

The words for executable specs ([ADR-010](technical/adr/010-spec-first-gherkin-specs.md), [ADR-011](technical/adr/011-integration-test-level.md)).

| Term | Meaning in this repo | Avoid |
|---|---|---|
| **Test Level** | What kind of thing a Gherkin scenario drives — `e2e` (real UI, real browsers), `integration` (an outbound adapter through its port, on a real-browser harness page; [ADR-011](technical/adr/011-integration-test-level.md)), and `domain` (the pure domain, called directly). The second folder under `specs/<concept>/`. Each Test Level has its own runner setup and driver code; there is no shared DSL across them. | "layer" (collides with the architecture/FSD layer above) |
| **Data table** | The table under a Gherkin step. It always starts with a header row naming its columns, even with one column (`\| item \|`), so the step code reads rows by column name (`hashes()`) and the docs site can show the first row as the header. | |
| **Stereotype** | A named, valid default record for test data ("an estimated item"), which a scenario overrides only where it depends on a value. Lives in the concept folder (`specs/<concept>/stereotypes.ts`), where any of the concept's Test Levels can use it. Not the UML «stereotype» of the diagrams. | "fixture" (Playwright already uses it for its own injected objects) |
| **Harness page** | The `integration` Test Level's test-only page (`specs/shared/integration/harness/`): it imports the real adapters and installs them on `window.__harness`, one entry per port, for the port drivers to call. | "harness" alone for its dev server; say harness server |
| **Port driver** | The Node-side object an `integration` step calls instead of `page.evaluate`: one per port, its type derived from the port type. Details below the table. | "driver layer" (collides with layer) |
| **Docs site** | The website built from `docs/` and `specs/` by the `site/` workspace package and published with GitHub Pages ([ADR-012](technical/adr/012-docs-website.md)); its spec pages are generated from the `.feature` files. | "docs website" |
| **Concept folder** | The first folder under `specs/`, one per feature area (for example `live-session`). Details below the table. | |

Details that don't fit a cell:

- **Port driver**<br>
  The type is `Remote<Port>` in `specs/shared/integration/remote.ts`. For an object that
  stays in the page, such as the session `JoinSession`'s `asFacilitator` or
  `asParticipant` returns, the driver wraps a `JSHandle` (`remoteHandle()`), and that
  object's `on…` callbacks, which stay in the page, are driven by `listenersOf()`.
- **Concept folder**<br>
  Its name needn't match a concept doc's: a spec belongs to the docs that link to it,
  from the rule it checks or from a technical concept's "Specs" table, and every spec is
  linked from at least one doc. The one exception is `specs/shared/`, which holds driver
  code every concept uses, not a feature area.

## Feature-Sliced Design

These words belong to FSD only. They do not describe the target layers above.

| Term | Meaning |
|---|---|
| **Slice** | A folder inside an FSD layer that groups one business concept (for example `entities/estimate`). |
| **Segment** | A purpose-named folder inside a slice: `model`, `api`, `lib`, `ui`. Note that FSD's `model` segment is not "the domain model" in the DDD sense. |
| **Public API** | The barrel file (`index.ts`) of a slice; the only thing other slices may import. |

[ADR-004](technical/adr/004-feature-sliced-design-architecture.md) and ADR-005 are accepted history
and use "lane" and "slice" in their own sense. They are not rewritten.

## Domain concepts

| Term | Meaning |
|---|---|
| **Type** | A TypeScript type or interface in the code. In new architecture prose we say "type" for code-level things and avoid "shape" and "model" (FSD's `model` segment name is exempt; older docs such as ADR-005 still say "shape"). |
| **Aggregate** | A cluster of data changed together as one unit, with one root. Here: the **session** is the aggregate root. It contains the items, the rounds, the submissions and the final results. |
| **Entity** | In the DDD sense: something with its own identity that changes over time, such as an item or a round. Say **FSD entities layer** for the folder `src/entities`. |
| **Value object** | A value with no identity, compared by content and validated on creation. `Estimate` is one (`createEstimate`). |
| **Session** | One estimation meeting. Live (peer to peer) or manual. |
| **Saved session** | What a save keeps of a session: its name, unit and items with their final results, never a running round. A value object made only by `createSavedSession` (untrusted input such as a file) or `savedSessionOf` (the session itself) ([session-persistence](domain/concepts/session-persistence.md)). The session file is how it is written down; say "saved session" for the value. |
| **Live mode** | The session mode in which participants submit their own estimates from their own devices, peer to peer. The UI's "Start collaborative"; older docs say "Mode A" ([live-collaboration](domain/concepts/live-collaboration.md)). |
| **Manual mode** | The session mode in which the facilitator alone types in the agreed values. The UI's "Start single-user"; older docs say "Mode B" ([live-collaboration](domain/concepts/live-collaboration.md)). |
| **Round** | One pass of everyone estimating one item; the facilitator can retry it. |
| **Submission** | One participant's estimate for the current round. It counts once the facilitator's roster shows it; until then the participant sees it as sending or not delivered. |
| **Roster** | The values-free list of who has submitted, sent in the snapshot ([ADR-003](technical/adr/003-session-reliability-model.md)). |
| **Snapshot** | A derived, read-only copy of the facilitator's round state that participants hold (applied via `applyRoundSnapshot` to a `LiveRound`). The facilitator stays the authority. |
| **Peer transport** | How the browsers of a live session reach each other over the WebRTC mesh, and what they may send: the connection states, the wire actions and the trust boundary ([peer-transport](technical/concepts/peer-transport.md)). |
| **Wire action** | One kind of message the peers exchange: `syncState`, `announce`, `submitEstimate` or `requestSnapshot`. A request goes to one peer and is answered; a message is broadcast ([peer-transport](technical/concepts/peer-transport.md#wire-actions)). |
| **Connection state** | The status of the peer link. It describes the link, not the estimate, so it is outside the aggregate. |
| **Participant identity** | A participant's stable client id. Also outside the aggregate. |
| **Role's session** | The live session a client holds, shaped for its role (`FacilitatorSession`, `ParticipantSession`). Avoid "transport session". Details below the table. |
| **Facilitator's peer** | The peer a participant's session treats as the facilitator: the first connected one that announced the facilitator's participant id. Say "peer" for a connection, "participant" for a person. |
| **Connection diagnosis** | The feature: what a browser records about its live-session connections, shown at `/diagnosis` as a report a tester sends to the organiser (the Developer). Holds no names, values or addresses ([connection-diagnosis](technical/concepts/connection-diagnosis.md)). Outside the aggregate. |
| **Diagnostics log** | Where the connection diagnosis keeps its entries: the `DiagnosticsLog` port, implemented in browser storage with one key per tab. Say "diagnostics log", not "diagnosis log" or "recording". |
| **Attempt** | One WebRTC connection between two peers, counted once it has the other side's session description. Numbered per tab in the connection diagnosis, not tied to a peer id. |
| **Room error** | A failure the transport library reports for a live session's room: a relay unreachable, a link to one peer not built, a wrong room password, and others. Recorded in the connection diagnosis ([peer-transport](technical/concepts/peer-transport.md#connection-state-machine)). |
| **Join failure** | The room errors that mark a live session `disconnected`: a link to a peer that couldn't be built, a room password that didn't match, a failed handshake. Every other room error is only recorded. Say "join failure", not "join error", except for the `join-error` diagnosis entry that records one. |
| **AggregateResult** | Unrelated to the **Aggregate** entry above despite the shared prefix — matches the actual `AggregateResult` type in `src/domain/estimate/types.ts`. The group range three-point estimation produces for an item: min, expected, ci90, max ([estimation-method](domain/concepts/estimation-method.md)). |
| **Uncertainty level** | One of 5 Cone-of-Uncertainty phases a participant selects per item, per view, used only for guidance, never synced ([estimation-method](domain/concepts/estimation-method.md)). |
| **Guidance ceiling** | The worst case an uncertainty level suggests at least: Best × High mult. / Low mult. A worst case below it gets the narrow-range nudge, one at or above it a calm confirmation ([estimation-method](domain/concepts/estimation-method.md)). |
| **Bias guard** | A check that nudges against a known estimation trap — the symmetric-range nudge, the rounding suggestion, the narrow-range nudge, the outlier flag. It never blocks submitting or finalizing ([estimation-method](domain/concepts/estimation-method.md)). |

Details that don't fit a cell:

- **Role's session**<br>
  The facilitator's session sends snapshots, takes estimates and answers snapshot
  requests; a participant's session sends estimates and snapshot requests to the
  facilitator and takes only the facilitator's snapshots.

## Working rule

- Use the other person's term when they have one. Say a new word only after defining it
  here or inline on first use.
- If a word means two things (layer, entity, model), qualify it: "FSD layer", "FSD entities
  layer".
