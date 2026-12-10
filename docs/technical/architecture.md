# EstiMate — Technical Architecture

**Status:** Accepted. Structured after [arc42](https://arc42.org); this is the living description of the current architecture.
**Based on:** [prd.md](../domain/prd.md) and its domain concepts
([live-collaboration](../domain/concepts/live-collaboration.md),
[estimation-method](../domain/concepts/estimation-method.md),
[session-persistence](../domain/concepts/session-persistence.md)), the design handoffs in
`design_handoff_estimate_app/` and `design_handoffs/`, [ADR-001](adr/001-live-collaboration-architecture.md), [ADR-003](adr/003-session-reliability-model.md), [ADR-009](adr/009-architecture-style-fsd-vs-hexagonal-core.md)

This document, and everything else under `docs/technical/`, describes how the domain model
in `docs/domain/` is realized in code — the technical model depends on the domain model,
never the reverse. Decisions and their history live in the [ADRs](adr/); implementation
detail of single topics lives in [concepts/](concepts/). This document is the map: it states
how the system is built today, holds the context view and the building-block views, and
links out for the rest. The words it uses are defined in the [glossary](../glossary.md).

## 1. Introduction and goals

EstiMate is a live three-point estimation tool for dev teams. A team estimates a backlog
item by item, each member gives a best, most likely and worst case, and the app turns the
submissions into a range with a confidence interval and counters known estimation biases
([PRD](../domain/prd.md) §2).

| Goal | Meaning for the architecture |
|---|---|
| Estimate live, together, with no server we operate | Peer-to-peer sessions (ADR-001) on a static single-page app |
| A solo facilitator can use it too | Manual mode shares the estimation engine and the screens with Live mode |
| Defensible ranges, bias guards | The estimation engine is pure, framework-free and identical in both modes |
| Save and reopen a session later | Local-first, file-based persistence (section 8) |

Stakeholders: the facilitator, the participants, and the maintainers (Christian and Claude Code).

## 2. Constraints

| Constraint | Source |
|---|---|
| No backend operated by the product for live communication. Signaling uses public [Nostr](https://nostr.com) relays, NAT traversal uses public [STUN](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Protocols) servers | ADR-001, PRD §6 |
| Static SPA: React 19, TypeScript (`strict`, `noUncheckedIndexedAccess`), Vite, [Zustand](https://zustand.docs.pmnd.rs), `react-router`, Phosphor icons. oxlint lints (it is the `create-vite` default, equivalent for our needs) and Prettier formats | `package.json`, ADR-006 |
| Nocturne design system ported verbatim (`src/design/nocturne.css` is never edited, no Tailwind) | Section 9, product and design decisions |
| Last two versions of evergreen Chrome, Firefox, Safari and Edge | AGENTS.md |
| Solo-maintained: every change goes through a branch and a PR with required CI checks, Conventional Commit titles | AGENTS.md, [runbook](runbook.md) |

## 3. Context and scope

| Legend | Meaning |
|---|---|
| Solid arrow | A synchronous use or file access |
| Dotted arrow | Asynchronous network traffic or served content |
| Double arrow | Both directions |
| Dashed box | External system |

Edge labels say what crosses the edge.

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 60, "rankSpacing": 90, "padding": 14}}}%%
flowchart LR
  Fac["Facilitator<br/>[Person]"]
  Par["Participants<br/>[People]"]
  App["EstiMate<br/>[Static single-page app in the browser]"]
  Peers["Other EstiMate instances<br/>[Participants' browsers]"]
  Relays["Signaling relays<br/>[Public Nostr relays]"]
  Stun["STUN servers<br/>[Public servers]"]
  Files["Files, browser storage<br/>and clipboard<br/>[Saved sessions, participant id,<br/>diagnostics log, report copy]"]
  Fac -->|runs the session| App
  Par -->|join with a code,<br/>submit estimates| Peers
  App <-.->|WebRTC data channels| Peers
  App <-.->|offers and answers| Relays
  App -.->|NAT discovery| Stun
  App <-->|session file, id,<br/>diagnostics, report| Files
  linkStyle default stroke:#8a93a6,stroke-width:2px
  classDef person fill:#dbe6ff,stroke:#3d56a6,stroke-width:2px,color:#14171f
  classDef sys fill:#d3eddb,stroke:#2f7a43,stroke-width:2px,color:#14171f
  classDef ext fill:#ffffff,stroke:#555555,color:#14171f,stroke-dasharray: 5 5
  class Fac,Par person
  class App sys
  class Peers,Relays,Stun,Files ext
```

| External party | Interface |
|---|---|
| Other EstiMate instances | Direct [WebRTC](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API) data channels, typed wire actions (`adapters/network/actions.ts`). Every inbound message is untrusted ([trust boundary](concepts/peer-transport.md)) |
| Signaling relays | [Trystero](https://trystero.dev)'s [Nostr](https://nostr.com) strategy exchanges offers and answers. The e2e suite uses a local WebSocket relay instead (ADR-007) |
| STUN servers | Public servers for NAT traversal ([STUN](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Protocols), [RFC 8489](https://www.rfc-editor.org/rfc/rfc8489)). No [TURN](https://developer.mozilla.org/en-US/docs/Web/API/WebRTC_API/Protocols) server ([RFC 8656](https://www.rfc-editor.org/rfc/rfc8656)) is operated (ADR-001) |
| Files, browser storage and clipboard | A stable per-browser participant id; the diagnostics log of the [connection diagnosis](concepts/connection-diagnosis.md); session files, a download on save and a file the user picks on load; the diagnosis report, downloaded or copied to the clipboard |

## 4. Solution strategy

| Strategy | Decision |
|---|---|
| Hexagonal core with an FSD UI | Pure domain, application (use cases and stores), adapters for the outside world (a [hexagonal](https://alistair.cockburn.us/hexagonal-architecture/) core), and a [Feature-Sliced Design](https://feature-sliced.design) UI. Dependencies point inward ([ADR-009](adr/009-architecture-style-fsd-vs-hexagonal-core.md), [ADR-004](adr/004-feature-sliced-design-architecture.md)) |
| Peer-to-peer live sessions | [Trystero](https://trystero.dev) over WebRTC, no operated backend (ADR-001) |
| Facilitator owns the live state | Versioned rounds, a values-free submission roster, acknowledged submissions (ADR-003) |
| One estimation engine for both modes | `aggregateEstimates` is called with N submissions or one (section 8) |
| Four small stores | Session, connection and each role's round state are separate Zustand stores (ADR-005, ADR-013) |
| Wiring at composition time | `src/app` picks which adapter fills which port and hands the use-case hooks the live link and its two role components and the identity, download, session-file, diagnostics log and clipboard ports through React contexts (section 8) |
| Boundaries enforced by tools | [Steiger](https://github.com/feature-sliced/steiger) for the UI, [dependency-cruiser](https://github.com/sverweij/dependency-cruiser) for the layer imports, type tests for the store views (section 5) |

## 5. Building block view

### Level 1: layers

Features and adapters may also use domain types directly; those edges are left out to keep the
diagram readable. The arrow from the UI to the application layer stands for both of its uses:
calling use cases and reading the stores. `src/app` (composition) sits beside the UI folders in
the FSD layer order but is the one place allowed to import an adapter, so the adapter box is wired
in there.

| Legend | Meaning |
|---|---|
| Solid arrow | A call, pointing at the callee. When the callee is an adapter, the call goes through an interface the application owns, so the source-code dependency still points inward |
| Double arrow | Calls in both directions |
| Dashed amber arrow | The adapter implements that interface, wired in at composition time |
| Dashed box | External system |

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 80, "rankSpacing": 150, "padding": 14}}}%%
flowchart LR
  UI["UI (FSD)<br/>[Pages, widgets, features]"]
  APP["APPLICATION<br/>[Use cases, state stores]"]
  DOM["DOMAIN<br/>[Pure rules and value types]"]
  AD["ADAPTERS<br/>[Network, storage, file download,<br/>clipboard]"]
  Ext["Peers, relays, browser<br/>storage, downloads, clipboard<br/>[External systems]"]
  UI -->|calls| APP
  APP -->|uses rules| DOM
  APP <-->|peer messages in,<br/>calls out via ports| AD
  AD -.->|implements ports| APP
  AD <-->|I/O| Ext
  linkStyle default stroke:#8a93a6,stroke-width:2px
  linkStyle 3 stroke:#d98a1c,stroke-width:3px,stroke-dasharray:7 5
  classDef ui fill:#dbe6ff,stroke:#3d56a6,stroke-width:2px,color:#14171f
  classDef app fill:#d3eddb,stroke:#2f7a43,stroke-width:2px,color:#14171f
  classDef dom fill:#fbe9bf,stroke:#9a6f1e,stroke-width:2px,color:#14171f
  classDef ad fill:#ecd8f1,stroke:#7a3d8c,stroke-width:2px,color:#14171f
  classDef ext fill:#ffffff,stroke:#555555,color:#14171f,stroke-dasharray: 5 5
  class UI ui
  class APP app
  class DOM dom
  class AD ad
  class Ext ext
```

### Level 2: what is inside each layer

| Legend | Meaning |
|---|---|
| Solid arrow | A synchronous call or write, pointing at the callee |
| Double arrow | Both directions |
| Dotted arrow | An event or callback from an adapter |
| Dashed box | External system |
| `[type]` line | The kind of component, under its name |

Ports and the "implements" relationship appear in the level 1 view only.

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 70, "rankSpacing": 90, "padding": 14}}}%%
flowchart LR
  subgraph UI["UI (FSD)"]
    direction TB
    Root["Composition root<br/>[App shell and provider]"]
    Pages["Pages and widgets<br/>[React Components]"]
    Features["Features<br/>[React Components and hooks]"]
  end
  subgraph APP["APPLICATION"]
    direction TB
    UseCases["Use cases<br/>[Hooks, live link<br/>and role components]"]
    Stores["State stores<br/>[Zustand stores]"]
  end
  subgraph AD["ADAPTERS"]
    direction TB
    Net["Network and wire parsing<br/>[Trystero adapter]"]
    Store["Storage<br/>[Browser storage adapter]"]
    File["Files<br/>[Session-file and download adapters]"]
    Clip["Clipboard<br/>[Browser clipboard adapter]"]
  end
  subgraph DOM["DOMAIN"]
    direction TB
    Core["Estimate and session rules<br/>[Pure functions and value types]"]
  end
  Ext["Peers, relays, browser<br/>storage, downloads, clipboard<br/>[External systems]"]
  Root -->|creates the live link<br/>with the adapter| UseCases
  Root -->|creates the JoinSession port<br/>with createJoinSession| Net
  Pages -->|composes| Features
  Features -->|calls| UseCases
  Pages & Features -->|reads state,<br/>trivial setters| Stores
  UseCases -->|uses rules| Core
  UseCases -->|reads and writes| Stores
  UseCases -->|send, join, leave<br/>via transport port| Net
  Net -.->|validated peer messages<br/>to registered handlers| UseCases
  UseCases -->|reads identity, records and<br/>reads the diagnostics log via ports| Store
  Net -->|records connection facts<br/>via diagnostics log port| Store
  UseCases -->|saves and opens session files,<br/>downloads the report via ports| File
  UseCases -->|copies the report<br/>via clipboard port| Clip
  Net <-->|WebRTC, relays| Ext
  Store <-->|browser storage| Ext
  File <-->|downloads,<br/>picked files| Ext
  Clip -->|writeText| Ext
  linkStyle default stroke:#8a93a6,stroke-width:2px
  style UI fill:#dbe6ff,stroke:#3d56a6,stroke-width:2px,color:#14171f
  style APP fill:#d3eddb,stroke:#2f7a43,stroke-width:2px,color:#14171f
  style DOM fill:#fbe9bf,stroke:#9a6f1e,stroke-width:2px,color:#14171f
  style AD fill:#ecd8f1,stroke:#7a3d8c,stroke-width:2px,color:#14171f
  classDef ui fill:#b9ccf7,stroke:#3d56a6,color:#14171f
  classDef app fill:#b2dfc0,stroke:#2f7a43,color:#14171f
  classDef dom fill:#f6d891,stroke:#9a6f1e,color:#14171f
  classDef ad fill:#dcbfe5,stroke:#7a3d8c,color:#14171f
  classDef ext fill:#ffffff,stroke:#555555,color:#14171f,stroke-dasharray: 5 5
  class Root,Pages,Features ui
  class UseCases,Stores app
  class Core dom
  class Net,Store,File,Clip ad
  class Ext ext
```

| Box | Layer | Responsibility |
|---|---|---|
| **Estimate and session rules** | Domain | Everything pure: `Estimate` and its factory, aggregation, guards, uncertainty guidance, item and round types, roster, snapshot, resend and connection rules, label rules, the finalize rule. No React, no I/O. Keeps the 100% coverage threshold. |
| **Use cases** | Application | Submit, reveal, retry, finalize, join and leave, as straight-line code: read state, call a domain decision, write state, trigger an effect. The use-case hooks, the live link and the two role components (factory functions) belong here. The live link owns the one connection and what both roles share; each role component holds its role's part ([collaboration-mode](concepts/collaboration-mode.md#component-responsibilities)). The application layer owns the ports the adapters implement, such as the peer transport (`ports/outbound/networkTransport.ts`). |
| **State stores** | Application | The Zustand stores holding session, round and connection state. The UI reads them with selectors and may call a few trivial field setters (session name, unit, item selection and text fields). Every other write goes through a use case. |
| **Network and wire parsing** | Adapters | The Trystero/WebRTC transport, signaling, and validation of untrusted peer messages into domain values. It implements the transport port, delivers validated messages to the handlers the live link and the role components registered, and never touches the stores. It records peers, room errors and each WebRTC attempt into the diagnostics log ([connection diagnosis](concepts/connection-diagnosis.md)). |
| **Storage** | Adapters | The stable per-browser participant id, and the diagnostics log, one key per tab, checking each entry it reads back. It implements the identity and diagnostics log ports. |
| **Files** | Adapters | Saves a session as a version-1 file the browser downloads, and opens a file the user picked, checking its format before the domain checks its rules. It implements the session-file port ([session-persistence](concepts/session-persistence.md)). Also hands the diagnosis report to the browser as a download, implementing the download port. |
| **Clipboard** | Adapters | Puts the diagnosis report on the clipboard. It implements the clipboard port. |
| **Composition root** | UI (`src/app`, FSD's app layer) | `App.tsx` provides the identity, download, session-file, diagnostics log and clipboard ports, and the live-session provider builds the live link and both role components with the network adapter; the live link and the network adapter both record into that one diagnostics log, and the provider hands them to the UI as `LiveSessionApi`. The one place in the UI that may import an adapter and the application's composition entry (`ui-no-adapters`, `composition-root`). |
| **Features** | UI | UI-only features and their components. They call use cases and add navigation. |
| **Pages and widgets** | UI | Screens and widgets composed from features and shared UI, plus routing (ADR-006) and the design system. |
| **Peers, relays, browser storage, downloads** | External | Not part of the codebase. |

### Where things live

| Part | Location |
|---|---|
| Domain | `src/domain` (rules and types), `src/domain/estimate` (the estimation engine, formerly `/calc`), `src/domain/diagnosis` (the connection diagnosis: candidate parsing, peer-id shortening, the connection states, the log cap, the report text) |
| Application | `src/application`: `stores/` (session, connection, facilitator round, participant round, plus the narrowed `publicStores`), `useCases/` (the use cases, the live link, the two role components and their `LiveSessionApi` context and hook), `ports/outbound/` (the peer transport and the identity, download, session-file, diagnostics log and clipboard ports) and `ports/` (the React contexts that hand those five ports to the use cases), `composition.ts` and `testing.ts` (entries for `src/app` and tests only), `index.ts` (the barrel the UI imports) |
| Adapters | `src/adapters/network` (Trystero transport, wire actions and parsing, signaling), `src/adapters/storage` (participant id, diagnostics log), `src/adapters/file` (session files: format, file name, saving and opening; the download), `src/adapters/clipboard` (diagnosis report copy) |
| Composition | `src/app`: `App.tsx` provides the identity, download, session-file, diagnostics log and clipboard ports, `LiveSessionProvider.tsx` is the thin React shell that wires the network adapter into the live link, creates both role components on it and provides them as `LiveSessionApi` |
| UI | `src/pages`, `src/widgets`, `src/features`, `src/entities` (`item`, `estimate`), `src/shared`. The slice mapping is in ADR-004 and the placement helper is the `react-webapp-architecture` plugin's code-placement skill |
| Styling | `src/design` holds the verbatim Nocturne port and generic composed patterns, component CSS sits beside its component |

### Rules

Dependencies point inward, and only `src/app` touches an adapter. The architecture rules, with
the scanner or review that enforces each, are in [architecture-rules.md](architecture-rules.md).

## 6. Runtime view

| Scenario | Where it is described |
|---|---|
| Join a live session, participant and facilitator sides | [collaboration-mode](concepts/collaboration-mode.md): join sequence |
| Estimate round, reveal, retry, finalize | [collaboration-mode](concepts/collaboration-mode.md): estimate round and facilitator reveal |
| Late join and reconnect: the snapshot pull | [collaboration-mode](concepts/collaboration-mode.md): snapshot pull on connect and reconnect |
| Facilitator moves between items, participants follow | [collaboration-mode](concepts/collaboration-mode.md): moving between items |
| Connection states and what a participant is told | [peer-transport](concepts/peer-transport.md): connection state machine |
| End-to-end flows under test | [e2e-testing](concepts/e2e-testing.md) |
| Manual-mode estimate and finalize | The same use cases without the live link: `finalizeEstimate` aggregates one estimate with the shared engine |

## 7. Deployment view

The app is a static bundle with no server-side component. CI builds and checks it on every pull
request and on `main`. A push to `main` triggers a build and the IONOS Deploy Now pipeline, which
copies the bundle to IONOS Webspace. Browsers load the bundle from there and run the app, after
which live sessions run peer to peer (section 3).

| Legend | Meaning |
|---|---|
| Solid arrow | A synchronous step |
| Dotted arrow | An asynchronous dispatch or a request over the network |
| Dashed box | External system |

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 60, "rankSpacing": 90, "padding": 14}}}%%
flowchart LR
  subgraph PIPE["DEPLOY PIPELINE"]
    direction LR
    Build["Build<br/>[GitHub Actions job]"]
    Trigger["Trigger deployment<br/>[GitHub Actions job]"]
    Deploy["Deploy to IONOS<br/>[GitHub Actions workflow]"]
  end
  Api["IONOS Deploy Now API<br/>[External service]"]
  Web["IONOS Webspace<br/>[Static file host]"]
  Browser["Browser<br/>[Runs the single-page app]"]
  Build --> Trigger
  Trigger -.->|dispatch deployment| Api
  Api -.->|start workflow| Deploy
  Deploy -->|rsync over SSH| Web
  Browser -.->|loads the bundle| Web
  linkStyle default stroke:#8a93a6,stroke-width:2px
  style PIPE fill:#d3eddb,stroke:#2f7a43,stroke-width:2px,color:#14171f
  classDef job fill:#b2dfc0,stroke:#2f7a43,color:#14171f
  classDef ext fill:#ffffff,stroke:#555555,color:#14171f,stroke-dasharray: 5 5
  class Build,Trigger,Deploy job
  class Api,Web,Browser ext
```

The e2e suite runs against a locally self-hosted signaling relay by default and against the
public relays nightly ([ADR-007](adr/007-e2e-dual-mode-signaling.md)). The pipeline, secrets and
releases are in the [runbook](runbook.md).

## 8. Crosscutting concepts

| Concept | Summary | Detail |
|---|---|---|
| Estimation engine | One aggregation function for both modes (min of best, median of likely, max of worst, McConnell's CI90), bias guards that return structured signals, and `Estimate` as a self-validating value type created only through `createEstimate` | [estimation-engine](concepts/estimation-engine.md) |
| Live sync | Room id is the 6-character session code (Crockford base32, no deep link) under the fixed `appId` `estimate-app-v2`, versioned with Trystero's wire protocol so browsers on builds that can't talk to each other never meet. Trystero's [Nostr](https://nostr.com) strategy is the default (the library's own robustness ranking is Nostr, MQTT, BitTorrent, IPFS, and the Supabase and Firebase strategies need your own project). A self-hosted WebSocket relay is the escape hatch. An optional room password AES-GCM-encrypts the signaling handshake, without it the room id is visible as metadata on the relay. The facilitator's items are the single source of truth: participants send estimates only to the facilitator, and everyone else receives `syncState` snapshots. A peer that connects or reconnects pulls the snapshot itself (`requestSnapshot`) | ADR-001, ADR-003, [collaboration-mode](concepts/collaboration-mode.md) |
| Reliability | Versioned rounds, a values-free roster, acknowledged submissions with a kind-driven retry policy, a stable per-browser participant id, role-asymmetric link state | ADR-003 |
| Trust boundary | Every inbound peer message is validated into domain values at the adapter edge, so the UI only sees valid `Estimate`s | [peer-transport](concepts/peer-transport.md): trust boundary |
| Wiring at composition time | Ports are the real boundaries: the application owns them and adapters implement them (peer transport, participant identity, file download, session-file, diagnostics log and clipboard, all in `ports/outbound`). The use-case hooks reach the live link and its role components, and the identity, download, session-file, diagnostics log and clipboard ports, through React contexts, because a hook cannot import an object created at runtime ([below](#how-the-use-cases-reach-the-ports)). Their face for the hooks, `LiveSessionApi`, is a handle, not a port: the application implements it itself. `src/app` is the only place that creates the live link with the adapter and fills the contexts (`ui-no-adapters`, `composition-root`) | [glossary](../glossary.md): port and handle, ADR-009 |
| State and UI access | Four stores in the application layer, read-only narrowed views for the UI, use cases for rule-bearing writes (`ui-reads-views`, `store-vs-usecase`) | ADR-005, ADR-009, ADR-013 |
| Navigation | `react-router`. Use cases contain no navigation, `features/session-lifecycle` wraps them with it | ADR-006 |
| Persistence | Local-first and **file-based**, with no accounts and no cross-device sync in the MVP. The saved session and its rules are domain code (`domain/savedSession.ts`); the file format, the file name and the browser I/O are the session-file adapter, and **save and load both go through its port**. A picked file is untrusted input and becomes a saved session only through the domain's factory. The UI wiring of the Save button, the Load row and the unsaved-changes cues is in the [session-persistence](concepts/session-persistence.md) technical concept; the loaded-session card and the entry-screen guard are in the [collaboration-mode](concepts/collaboration-mode.md) component responsibilities. The rules are in the domain concept | [session-persistence](../domain/concepts/session-persistence.md) (domain), [session-persistence](concepts/session-persistence.md) (technical) |
| Estimation unit | The facilitator picks hours, days or weeks per session. The false-precision guard's rounding granularity derives from the unit through a lookup, and the unit travels on `SessionSnapshot`, which is how the participant view receives it | [estimation-engine](concepts/estimation-engine.md) |
| Testing | Unit and component tests, a thin Playwright layer for real WebRTC, type tests for the store views, 100% coverage on the domain. Spec-first: executable Gherkin specs under `specs/<concept>/<test level>/`, three Test Levels (`e2e` and `integration` via `playwright-bdd`, `domain` via `quickpickle`) | ADR-002, ADR-007, ADR-010, ADR-011, [e2e-testing](concepts/e2e-testing.md), [integration-testing](concepts/integration-testing.md) |
| Accessibility | oxlint `jsx-a11y`, `jest-axe` scans, `@axe-core/playwright` scans, a tracked `color-contrast` exclusion | ADR-008 |
| Styling and shared UI | Nocturne is the single source of tokens and components. `shared/ui` holds thin wrappers over Nocturne classes (Button, Card, Field, Markdown and MarkdownEditor, LiveRegion, and so on). `Header` lives in `app/` because it carries screen and mode-aware logic. `RadioTile` is unused but kept as a design-system primitive. Composed patterns sit in their own files in `src/design`, and component CSS sits beside its component | Section 9, product and design decisions |

### How the use cases reach the ports

A port is plain TypeScript with no React, so adapters and the integration harness can
import it (`adapters-inward`). The use cases are React hooks: a hook can't take a
constructor parameter, and the application may not import an adapter (`app-layer-core`).
So a React context next to each port plays the constructor parameter's part, and only the
composition root fills it (`composition-root`). Lines: **solid** = import/call,
**dotted** = implements.

```mermaid
flowchart LR
  subgraph uilane["UI · src/app"]
    App["App.tsx<br/>[Composition root]"]
  end
  subgraph applane["APPLICATION · src/application"]
    direction TB
    UC["useSaveSession, useLoadSessionFile<br/>[Use cases]"]
    Ctx["ports/sessionFilesContext.ts<br/>[React context]"]
    Port["ports/outbound/sessionFiles.ts<br/>[Port: SessionFileApi]"]
  end
  subgraph adlane["ADAPTERS · src/adapters/file"]
    Ad["sessionFiles.ts<br/>[Adapter]"]
  end
  App -->|imports| Ad
  App -->|fills| Ctx
  UC -->|"useSessionFiles()"| Ctx
  Ctx -->|typed by| Port
  Ad -.->|implements| Port
  classDef ui fill:#b9ccf7,stroke:#3d56a6,color:#14171f
  classDef app fill:#b2dfc0,stroke:#2f7a43,color:#14171f
  classDef ad fill:#dcbfe5,stroke:#7a3d8c,color:#14171f
  class App ui
  class UC,Ctx,Port app
  class Ad ad
  style uilane fill:#dbe6ff,stroke:#3d56a6,stroke-width:2px,color:#14171f
  style applane fill:#d3eddb,stroke:#2f7a43,stroke-width:2px,color:#14171f
  style adlane fill:#ecd8f1,stroke:#7a3d8c,stroke-width:2px,color:#14171f
```

The identity, download, diagnostics log and clipboard ports work the same way; so does the
`LiveSessionApi` of the live link and its role components, though it is a handle, not a port.

## 9. Architecture decisions

| ADR | Decision |
|---|---|
| [001](adr/001-live-collaboration-architecture.md) | Peer-to-peer WebRTC for Live mode, Manual mode as a first-class fallback |
| [002](adr/002-testing-strategy.md) | Layered tests with a thin Playwright layer |
| [003](adr/003-session-reliability-model.md) | Facilitator-authoritative rounds and reliable delivery |
| [004](adr/004-feature-sliced-design-architecture.md) | Feature-Sliced Design as the enforced UI architecture (the UI part is still current) |
| [005](adr/005-session-store-decomposition.md) | Per-concern stores (the round store split per role by ADR-013) |
| [006](adr/006-router-adoption.md) | `react-router` replaces hand-rolled navigation |
| [007](adr/007-e2e-dual-mode-signaling.md) | Local relay for e2e by default, public relays nightly |
| [008](adr/008-accessibility-testing-strategy.md) | Three-layer automated accessibility checks |
| [009](adr/009-architecture-style-fsd-vs-hexagonal-core.md) | Hexagonal core with an FSD UI, extracted in stages 1 to 3d (done) |
| [010](adr/010-spec-first-gherkin-specs.md) | Spec-first development with executable Gherkin specs (`specs/`), replacing the retired board-walking task-picking algorithm |
| [011](adr/011-integration-test-level.md) | The `integration` Test Level: outbound adapters driven through their ports on a real-browser harness page |
| [012](adr/012-docs-website.md) | A docs site built with VitePress from `docs/` and `specs/`, published with GitHub Pages |
| [013](adr/013-live-round-state-by-role.md) | One round store per role; a live round's state leaves `Item` |

Product and design decisions that have no ADR:

| Decision | Reason |
|---|---|
| No authentication, open links | Consistent with local-first. Anyone with a link can join, so a link is access |
| No mode switching mid-session | If the live connection fails, the facilitator starts a fresh Manual-mode session |
| Estimation unit is set per session (hours, days or weeks), not per item | Resolves the PRD example (days) against the prototype (weeks). A native `<select>` in the Workspace sidebar |
| Nudge styling for the symmetric-range and false-precision guards uses the plain `.card-meta` caption | No distinct pattern exists in Nocturne, a design pass is a fast-follow |
| Nocturne is ported as-is, no Tailwind | Its values are hand-tuned (non-round spacing, OKLCH ramps), a second config would drift from `nocturne.css` |

## 10. Quality requirements

| Quality | Scenario | How it is met |
|---|---|---|
| Correctness | The same inputs give the same range in both modes | One pure engine, 100% domain coverage |
| Reliability | A dropped link or late join still ends on the right view | Snapshot pull, retry policy, versioned rounds (ADR-003), real-WebRTC e2e tests |
| Privacy | A participant never sees another's values before the reveal | Targeted sends to the facilitator, a values-free roster, round and snapshot types that can't hold values before the reveal |
| Zero operations | No server to run or pay for | Static hosting, public relays and STUN |
| Accessibility | Keyboard and screen-reader use of the estimate flow | ADR-008 |
| Maintainability | A new feature has an obvious home, a boundary violation fails CI | [Architecture rules](architecture-rules.md), the `react-webapp-architecture` plugin's placement skill and reviewer |

## 11. Risks and technical debt

Work items are tracked as plain GitHub issues — see AGENTS.md's [Picking the next task](../../AGENTS.md#picking-the-next-task).

| Item | Note |
|---|---|
| Facilitator disconnect stalls the session | Accepted MVP gap, no election or reassignment |
| Mesh topology | Direct peer connections suit small groups, which is the normal estimation session size |
| CSV export and the shareable link are not built | The Summary offers Save only. Export would be a further adapter behind a port, like the file download |
| Connection-fallback UX for peers that cannot connect directly | Not built |
| Outlier flag | `checkOutlier` exists in the domain but nothing in the reveal panel uses it |
| The Session Summary rows carry no unit suffix | Small gap in unit-aware labels |
| `AggregateStrategy` is an engineering default, not a facilitator setting | Needs a schema field and UI if teams want it |
| Guard thresholds (symmetric range 15%, outlier 40%) are untuned constants | Retune after real sessions |
| Live participants can open `/workspace` | A route guard in `app/` is planned, no domain rule is needed |
| The round is written in several places | A round state machine was decided against for now; a tagged-union phase is the form to use if the implicit states start to multiply (ADR-009, update 2026-10-12) |
| A layer checker that resolves imports can miss what it cannot resolve | Type-only imports and ESM-only packages are missing from its graph unless configured. The config enables both, reports unresolvable imports, and `scripts/layerRules.test.ts` fails if a rule stops firing |

## 12. Glossary

The architecture vocabulary is defined in [glossary.md](../glossary.md). Use those terms, and avoid the
words in its "Avoid" column.
