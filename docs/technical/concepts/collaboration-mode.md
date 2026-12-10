# Live Collaboration Mode — Technical Concept

Implements the process and rules described in
[live-collaboration](../../domain/concepts/live-collaboration.md) (domain concept).

## Overview

EstiMate has two session modes. **Manual mode** is single-user, held in memory and saved
to a file on request ([session-persistence](../../domain/concepts/session-persistence.md)).
**Live mode** lets named participants join a facilitator's session over a serverless
peer-to-peer mesh (Trystero over WebRTC, Nostr relays for signaling only) and submit
private three-point estimates that are revealed together. There is **no backend**: every
peer runs the same code and computes aggregates locally.

The facilitator's browser holds the one authoritative copy of the session
([ADR-003](../adr/003-session-reliability-model.md)); every participant's view is a
snapshot of it. This document covers how a live session is built:

- its **components** and where they live
- how a participant **joins**
- how an **estimate round** runs from submission to reveal
- how a late or **reconnecting** participant catches up
- how the facilitator **moves between items** and the participants follow

How the browsers reach each other, and what they may send, is its own concept:
[peer-transport](peer-transport.md).

## Component view

Layers and FSD slices are described in the
[architecture](../architecture.md)'s building block view.

- **Box**: a component, with its `[type]`; its responsibility is in the table below
- **Lane**: the layer or FSD layer the component lives in, named with its source folder
- **Inner box**: the stores, as one group; an edge from it applies to each store
- **Solid line**: a synchronous call
- **Dotted line**: an asynchronous callback, event or read
- **`<-->`**: bidirectional

```mermaid
flowchart TD
  subgraph pageslane["PAGES LANE &nbsp;·&nbsp; pages/*"]
    direction LR
    MS["ModeSelect<br/>[React Component]"]
    JS["JoinSession<br/>[React Component]"]
    PEV["ParticipantEstimateView<br/>[React Component]"]
    WS["Workspace<br/>[React Component]"]
  end

  subgraph sharedlane["SHARED LANE &nbsp;·&nbsp; shared/lib"]
    UCP["useConnectionPhase<br/>[React Hook]"]
  end

  subgraph shelllane["APP LANE &nbsp;·&nbsp; src/app"]
    NP["LiveSessionProvider<br/>[React Context Provider]"]
  end

  subgraph applane["APPLICATION LANE &nbsp;·&nbsp; src/application"]
    direction LR
    subgraph stores["STORES"]
      direction LR
      SessStore["useSessionStore<br/>[Zustand Store]"]
      ConnStore["useConnectionStore<br/>[Zustand Store]"]
      FRoundStore["useFacilitatorRoundStore<br/>[Zustand Store]"]
      PRoundStore["useParticipantRoundStore<br/>[Zustand Store]"]
    end
    Link["liveLink<br/>[Factory Function]"]
    FRole["facilitatorRole<br/>[Factory Function]"]
    PRole["participantRole<br/>[Factory Function]"]
    Port["networkTransport<br/>[Port Interface]"]
    Hook["useLiveSession<br/>[React Hook]"]
    Code["generateSessionCode<br/>[Function]"]
  end

  subgraph core["ADAPTERS LANE &nbsp;·&nbsp; src/adapters/network"]
    direction LR
    JSN["createJoinSession<br/>[Factory Function]"]
    Act["typed actions<br/>[Module]"]
    Conn["connection tracker<br/>[Module]"]
  end

  subgraph purelane["DOMAIN LANE &nbsp;·&nbsp; src/domain"]
    direction LR
    Calc["estimation engine<br/>[Pure Module]"]
    Policies["roster / snapshot / resend<br/>[Pure Modules]"]
    StoreRules["state rules<br/>[Pure Modules]"]
  end

  Trystero["trystero<br/>[External Library — WebRTC mesh + Nostr signaling]"]

  %% --- synchronous calls (solid) ---
  MS -->|"start, via the start use case"| ConnStore
  JS -->|"join, via the join use case"| ConnStore
  MS -->|"open as facilitator,<br/>via useStartCollaborative"| Hook
  JS -->|"open as participant,<br/>via useJoinFlow"| Hook
  MS -.->|"reads code"| Code
  NP -->|"creates the link and both roles,<br/>via createLiveSessionApi"| Link
  NP -->|"provides api via context"| Hook
  NP -->|"createJoinSession"| JSN
  Hook -->|"open"| FRole
  Hook -->|"open, sendEstimate"| PRole
  Hook -->|"reopen, leave"| Link
  FRole & PRole -->|"open through"| Link
  Link -->|"asFacilitator / asParticipant(code)"| Port
  JSN -.->|"implements"| Port
  PEV -->|"sendEstimate"| Hook
  WS -->|"Reveal / Retry,<br/>via the reveal use case"| FRoundStore
  WS -->|"Finalize / Retry:<br/>finalResult"| SessStore
  JSN -->|"creates"| Act
  JSN -->|"creates"| Conn
  Act <-->|"P2P messages (encrypted)"| Trystero
  Act -.->|"validate inbound"| Calc
  PRole -->|"requestSnapshot / sendEstimate"| Port
  FRole -->|"sendSnapshot"| Port
  FRole -->|"build snapshot, prune decisions"| Policies
  PRole -->|"resend decisions"| Policies
  FRole & PRole -->|"deriveConnectionStatus"| StoreRules
  PRole -->|"adopt snapshot"| SessStore & PRoundStore
  stores -->|"state transitions"| StoreRules

  %% --- asynchronous events / reads (dotted) ---
  Conn -.->|"onConnectionStateChange"| Link
  Act -.->|"onAnnounce"| Link
  JSN -.->|"onEstimate / onSnapshotRequest<br/>(facilitator's session)"| FRole
  Act -.->|"onFacilitatorSnapshot"| PRole
  Link -.->|"status, peer count, names"| ConnStore
  FRole -.->|"applyRemoteEstimate"| FRoundStore
  FRole -.->|"reads items"| SessStore
  FRole -.->|"reads names, removes a departed one"| ConnStore
  Link -.->|"reads own name"| ConnStore
  stores -.->|"state (read)"| pageslane
  PEV -->|"connection down"| UCP

  %% --- lane + node colours ---
  classDef ui     fill:#DDD6FE,stroke:#7C3AED,color:#2E1065
  classDef shared fill:#FBCFE8,stroke:#DB2777,color:#500724
  classDef app    fill:#99F6E4,stroke:#0D9488,color:#042F2A
  classDef pcore  fill:#BFDBFE,stroke:#2563EB,color:#0B2545
  classDef pure   fill:#E2E8F0,stroke:#64748B,color:#0F172A
  classDef shell  fill:#FEF08A,stroke:#CA8A04,color:#422006
  classDef ext    fill:#FFEDD5,stroke:#EA580C,color:#3F1D0B,stroke-dasharray:5 4

  class MS,JS,PEV,WS ui
  class UCP shared
  class SessStore,ConnStore,FRoundStore,PRoundStore,Link,FRole,PRole,Port,Hook,Code app
  class NP shell
  class JSN,Act,Conn pcore
  class Calc,Policies,StoreRules pure
  class Trystero ext

  style pageslane fill:#F5F3FF,stroke:#7C3AED,stroke-width:2px,color:#14171f
  style sharedlane fill:#FDF2F8,stroke:#DB2777,stroke-width:2px,color:#14171f
  style shelllane fill:#FEFCE8,stroke:#CA8A04,stroke-width:2px,color:#14171f
  style applane   fill:#F0FDFA,stroke:#0D9488,stroke-width:2px,color:#14171f
  style stores    fill:#CCFBF1,stroke:#0D9488,stroke-width:1px,color:#14171f
  style core      fill:#EFF6FF,stroke:#2563EB,stroke-width:2px,color:#14171f
  style purelane  fill:#F8FAFC,stroke:#64748B,stroke-width:2px,color:#14171f
```

### Component responsibilities

#### Pages FSD layer · `pages/*`

| Component | Responsibility |
|---|---|
| **ModeSelect**<br>«React Component» | Entry screen: start Manual mode, start Live mode, join, or load a saved session. |
| **JoinSession**<br>«React Component» | Collects the session code and a required name, normalises the code, joins, and moves on once the facilitator is reached. |
| **ParticipantEstimateView**<br>«React Component» | The participant's round, driven by `liveRound`: lobby, estimate form, waiting, already estimated, revealed. |
| **Workspace**<br>«React Component» | The working screen for both modes. |

- **ModeSelect with a loaded session**<br>
  A loaded session shows its card with Discard and is continued from the two start rows;
  Join and Load are hidden then.
- **ModeSelect with a running session**<br>
  A running session is sent back to its own screen: a joined participant to the estimate
  screen, a started session to the Workspace.
- **ParticipantEstimateView: revising**<br>
  Submits the participant's estimate, and lets them **revise** it while waiting, until the
  reveal.
- **ParticipantEstimateView: heading**<br>
  Its heading shows the session name with the code, or "Session" and the code until the
  first snapshot brings the name.
- **Workspace in Live mode**<br>
  It adds the session-code strip and connection status, and a facilitator gets the reveal
  panel (Reveal, Retry, Finalize; Update or Reopen once finalized) instead of estimate
  inputs.
- **Workspace marks the session started**<br>
  It marks the session started when it opens, so a reload counts as a running session.

#### Shared FSD layer · `shared/lib`

| Component | Responsibility |
|---|---|
| **useConnectionPhase**<br>«React Hook» | Turns "the connection is down" into what the user is told: `reconnecting` first, `lost` after a grace period. |

#### App FSD layer · `src/app`

| Component | Responsibility |
|---|---|
| **LiveSessionProvider**<br>«React Context Provider» | Thin React shell: builds the live link with the network adapter and the diagnostics log, and both role components on it, through one application factory; provides them to the app as `LiveSessionApi`, and leaves the room on unmount. |

#### Application layer · `src/application`

| Component | Responsibility |
|---|---|
| **useSessionStore**<br>«Zustand Store» | Session data: name, unit, items, active item, plus the saved baseline, the loaded file name and whether a mode has `started`. |
| **useConnectionStore**<br>«Zustand Store» | Live-connection state: mode, role, session code, own identity, status, peers and participant names. |
| **useFacilitatorRoundStore**<br>«Zustand Store» | The facilitator's rounds: each item's round number, reveal state and submissions. Holds state only: the state rules decide, and use cases validate and aggregate. |
| **useParticipantRoundStore**<br>«Zustand Store» | A participant's `liveRound`: the view of the active round taken from the facilitator's snapshots, plus their own submission. Holds state only: the state rules decide. |
| **liveLink**<br>«Factory Function» | The one open session, for both roles; details below the table. |
| **facilitatorRole**<br>«Factory Function» | Opens as facilitator. Takes estimates into the facilitator round store, answers snapshot requests, broadcasts a snapshot on every real store change, and forgets a departed participant's name. |
| **participantRole**<br>«Factory Function» | Opens as participant. Adopts the facilitator's snapshots, pulls one when the facilitator is found, and sends and resends its estimate with the retry policy. |
| **networkTransport**<br>«Port Interface» | The outbound port: opens a facilitator's or a participant's session, each carrying only its role's messages. |
| **useLiveSession**<br>«React Hook» | Hands the use cases the live link and the two role components from the provider's context. |
| **generateSessionCode**<br>«Function» | Returns a 6-character Crockford-base32 code (crypto RNG), used as both the shareable code and the Trystero room id. |

- **liveLink: the one open session**<br>
  Opening leaves the previous one, whichever role opens it.
- **liveLink: for both roles**<br>
  It announces this client, stores announced names, writes the status the user sees,
  records the diagnosis, and leaves.
- **liveLink: reopen**<br>
  It remembers the role it opened in, so reopen reconnects the session code in that role.
- **liveLink never asks which role it is**<br>
  Each role hands it how to join, how to derive the status, and its own handlers.
- **liveLink is framework-free**<br>
  The transport is passed in.

#### Adapters layer · `src/adapters/network`

| Component | Responsibility |
|---|---|
| **createJoinSession**<br>«Factory Function» | Implements the network transport port: opens the Trystero room, wires the connection tracker and typed actions, tracks the facilitator's peer, and installs each role's request rules (see [wire actions](peer-transport.md#wire-actions)). |
| **typed actions**<br>«Module» | Defines the four [wire actions](peer-transport.md#wire-actions) and validates every inbound message before passing it on. |
| **connection tracker**<br>«Module» | Peer join/leave and [join failures](peer-transport.md#connection-state-machine) → `connecting` / `connected` / `disconnected` plus the peer list. |

#### Domain layer · `src/domain`

| Component | Responsibility |
|---|---|
| **estimation engine**<br>«Pure Module» | The framework-free estimate math: validating an estimate and aggregating a group's estimates. |
| **roster / snapshot / resend**<br>«Pure Modules» | The session policies the role components apply: who is in the round, what a snapshot holds and when to rebroadcast it, when to resend an estimate. |
| **state rules**<br>«Pure Modules» | The rules the stores call and hold only the result of: connection, item, round, delivery and navigation. |

#### External library

| Component | Responsibility |
|---|---|
| **trystero**<br>«External Library» | Third-party: the WebRTC peer mesh, with Nostr relays for signaling only. No session data is stored on any relay. |

## Join sequence

The flows below are drawn as sequence diagrams rather than numbered flowcharts, so that each
step shows the component that takes it:

- **Group**: one browser; `trystero` sits between them
- **Box**: a component from the [component view](#component-view)
- **Solid arrow**: a call or a send
- **Dotted arrow**: an event, a reply or a read

```mermaid
sequenceDiagram
  box Facilitator browser
    participant MS as ModeSelect<br/>[React Component]
    participant WS as Workspace<br/>[React Component]
    participant CS as useConnectionStore<br/>[Zustand Store]
    participant FH as useLiveSession<br/>[React Hook]
    participant FR as facilitatorRole<br/>[Factory Function]
    participant FL as liveLink<br/>[Factory Function]
    participant FA as createJoinSession<br/>[Factory Function]
  end
  participant T as trystero<br/>[External Library]
  box Participant browser
    participant PA as createJoinSession<br/>[Factory Function]
    participant PL as liveLink<br/>[Factory Function]
    participant PR as participantRole<br/>[Factory Function]
    participant PH as useLiveSession<br/>[React Hook]
    participant PS as useConnectionStore<br/>[Zustand Store]
    participant JS as JoinSession<br/>[React Component]
    participant PEV as ParticipantEstimateView<br/>[React Component]
  end

  MS->>CS: Start collaborative estimation: new session code, role facilitator
  MS->>FH: open as facilitator, with the code
  FH->>FR: open
  FR->>FL: open as facilitator
  FL->>FA: open the session as facilitator
  FA->>T: join the room
  FL->>CS: connectionStatus = connecting
  MS->>WS: open the Workspace, showing the code

  JS->>PS: Join: code, name, participant id
  JS->>PH: open as participant, with the code
  PH->>PR: open
  PR->>PL: open as participant
  PL->>PA: open the session as participant
  PA->>T: join the room
  T-->>FA: a peer joined
  T-->>PA: a peer joined
  FA-->>FL: connection state changed
  FL->>CS: connectionStatus = connected, peer count 1
  CS-->>WS: "1 participant connected"
  Note over FL,PL: on every peer join, each live link sends announce again
  PL->>PA: announce (participant id, name)
  PA->>T: announce
  T-->>FA: announce
  FA-->>FL: a participant announced
  FL->>CS: store the participant's name
  FL->>FA: announce (facilitator, name)
  FA->>T: announce
  T-->>PA: announce: this peer is the facilitator
  PA-->>PR: the facilitator is reached
  PR->>PL: sync the status
  PL->>PS: connectionStatus = connected
  PS-->>JS: connected
  JS->>PEV: open the estimate screen, in the lobby
```

**Announce again on every peer join**<br>
Trystero replays no history, so a newcomer learns everyone's name only from a fresh
announce.

**A blank join changes nothing**<br>
Joining with a blank code or name is refused. Only a real join clears the round view a
previous session left behind and opens the connection.

## Estimate round & facilitator reveal

**Single owner**<br>
The facilitator's item list is the only source of truth
([ADR-003](../adr/003-session-reliability-model.md)). A Reveal or Retry is just another
`syncState` snapshot, not a wire event of its own.

**Targeted submission**<br>
A participant's estimate goes to the facilitator's peer only, so no other participant sees
it before the reveal.

**Acknowledged, roster converges**<br>
The facilitator acks each submission. The sender retries only after a `timeout` and gives
up on `disconnected` or `aborted`. The ack only tells the sender what failed. What actually
recovers a lost submission, or a lost ack, is the roster: on every snapshot, a participant
who isn't shown as submitted sends their estimate again, as it is, without validating it a
second time.

**What triggers a rebroadcast**<br>
The facilitator role subscribes to `useSessionStore`, `useConnectionStore` and
`useFacilitatorRoundStore` and rebroadcasts `syncState` whenever the active item, the
session name, the unit, the roster, the active round's reveal state or number, the
finalized set or the active item's final result changes.

**Pages change the stores through use cases**<br>
Submitting goes through the submit use case, and Reveal, Retry and Finalize through the
reveal use case, which also aggregates the submissions on Finalize.

```mermaid
sequenceDiagram
  box Facilitator browser
    participant WS as Workspace<br/>[React Component]
    participant SS as useSessionStore<br/>[Zustand Store]
    participant FR as useFacilitatorRoundStore<br/>[Zustand Store]
    participant FC as facilitatorRole<br/>[Factory Function]
    participant FA as createJoinSession<br/>[Factory Function]
  end
  participant T as trystero<br/>[External Library]
  box Participant browser
    participant PA as createJoinSession<br/>[Factory Function]
    participant PC as participantRole<br/>[Factory Function]
    participant PH as useLiveSession<br/>[React Hook]
    participant PR as useParticipantRoundStore<br/>[Zustand Store]
    participant PEV as ParticipantEstimateView<br/>[React Component]
  end

  Note over WS,PEV: the facilitator has picked an item, and the participant shows its estimate form

  PEV->>PR: Submit, via the submit use case: my own estimate
  PEV->>PH: send the estimate (item, round)
  PH->>PC: sendEstimate
  PC->>PA: request to the facilitator's peer, 800 ms timeout
  PA->>T: estimate
  T-->>FA: estimate
  FA-->>FC: an estimate arrived
  FC->>FR: add it to the round's submissions if item and round match
  FA-->>T: ack
  T-->>PA: ack
  FR-->>FC: store changed
  FC->>FA: syncState: roster shows the participant as submitted
  FA->>T: syncState
  T-->>PA: syncState
  PA-->>PC: the facilitator's snapshot
  PC->>PR: adopt the snapshot
  PR-->>PEV: waiting, with the delivery state
  Note over PC: a later snapshot still showing me unsubmitted sends the estimate again

  WS->>FR: Reveal, via the reveal use case: revealed = true
  FR-->>FC: store changed
  FC->>FA: syncState: revealed, with the frozen submissions
  FA->>T: syncState
  T-->>PA: syncState
  PA-->>PC: the facilitator's snapshot
  PC->>PR: adopt the snapshot
  PR-->>PEV: aggregated range and every participant's values

  alt Finalize (only once revealed)
    WS->>SS: Finalize: the reveal use case sets finalResult from the round's submissions
    SS-->>FC: store changed
  else Retry
    WS->>SS: Retry, via the reveal use case: finalResult cleared first
    WS->>FR: then the next round: round bumped, submissions cleared
    FR-->>FC: store changed
  end
  FC->>FA: syncState: the final result, or the new round
  FA->>T: syncState
  T-->>PA: syncState
  PA-->>PC: the facilitator's snapshot
  PC->>PR: adopt the snapshot
  PR-->>PEV: the final range, or the empty form for the new round
```

**An item finalized before the load**<br>
A session file keeps final results, not rounds. For such an item the reveal panel shows
the saved range and the participants without Submitted or Waiting tags, since no round is
open. It offers moving on and Reopen, but no Update, because there are no submissions to
update the range from.

## Snapshot pull on connect and reconnect

```mermaid
sequenceDiagram
  box Facilitator browser
    participant SS as useSessionStore<br/>[Zustand Store]
    participant FR as facilitatorRole<br/>[Factory Function]
    participant FL as liveLink<br/>[Factory Function]
    participant FA as createJoinSession<br/>[Factory Function]
  end
  participant T as trystero<br/>[External Library]
  box Participant browser, joining or reconnecting
    participant PA as createJoinSession<br/>[Factory Function]
    participant PR as participantRole<br/>[Factory Function]
    participant PRS as useParticipantRoundStore<br/>[Zustand Store]
    participant PEV as ParticipantEstimateView<br/>[React Component]
  end

  T-->>FA: a peer joined
  T-->>PA: a peer joined
  PA->>T: announce (participant id, name)
  FA-->>FL: a peer joined
  FL->>FA: announce again (facilitator, name)
  FA->>T: announce
  T-->>PA: announce: this peer is the facilitator
  PA-->>PR: the facilitator is reached
  PR->>PA: request the snapshot from the facilitator's peer
  PA->>T: snapshot request
  T-->>FA: snapshot request
  FA-->>FR: a snapshot is requested
  FR-->>SS: read the current session
  FR->>FA: the current syncState
  FA->>T: snapshot
  T-->>PA: snapshot
  PA-->>PR: the snapshot request resolves
  PR->>PRS: adopt the snapshot
  PRS-->>PEV: the correct view
```

**One pull per connect**<br>
A single fetch per connect or reconnect, not polling. A re-announce from the same peer,
triggered by an unrelated peer joining, changes nothing, so it does not trigger another
pull.

**The pull replaces an early push**<br>
A snapshot pushed before the facilitator's announce arrives is dropped; this pull replaces
it.

**Lands on the correct view**<br>
Lobby, estimating, waiting, already estimated or revealed, whatever the participant missed
while away.

## Moving between items

The rules for where a move goes are in the domain
[live-collaboration](../../domain/concepts/live-collaboration.md#rules) concept
(*Moving on and back follow the list*, *The active item follows the list*).

**Facilitator-only moves**<br>
The facilitator picks the active item: Previous, a click in the sidebar, or moving on with
Next, Finalize & next or Update & next. On the last item these read "View summary",
"Finalize & view summary" and "Update & view summary". A participant has no item list and
shows whichever item the latest snapshot names.

**State rules decide**<br>
The Workspace's item navigation asks the state rules where a move goes: the adjacent item
in list order, or the summary after the last one. Finalize & next moves on only if
finalizing worked.

**Moves are snapshots**<br>
Changing the active item changes the session store, so the facilitator role
rebroadcasts `syncState`, the same way it does for a Reveal or a Retry. A snapshot equal to
the last one sent is skipped.

**Fresh round per item**<br>
A participant keeps their own estimate only while the item and the round stay the same. On
a new item the form starts empty. With no active item, the participant waits in the lobby.

**Summary clears when done**<br>
Moving on from the last item opens the summary. If every other item is finalized, it also
clears the active item, so the snapshot names none and the participants return to the
lobby.

```mermaid
sequenceDiagram
  box Facilitator browser
    participant WS as Workspace<br/>[React Component]
    participant SR as state rules<br/>[Pure Modules]
    participant SS as useSessionStore<br/>[Zustand Store]
    participant FC as facilitatorRole<br/>[Factory Function]
    participant FA as createJoinSession<br/>[Factory Function]
  end
  participant T as trystero<br/>[External Library]
  box Participant browser
    participant PA as createJoinSession<br/>[Factory Function]
    participant PC as participantRole<br/>[Factory Function]
    participant RS as useParticipantRoundStore<br/>[Zustand Store]
    participant PEV as ParticipantEstimateView<br/>[React Component]
  end

  WS->>SR: move on or back: where to?
  SR-->>WS: the adjacent item, or the summary
  WS->>SS: make that item the active one
  Note over WS,SS: a sidebar click sets the active item directly
  SS-->>FC: store changed
  FC->>FA: syncState with the new currentItem
  FA->>T: syncState
  T-->>PA: syncState
  PA-->>PC: the facilitator's snapshot
  PC->>RS: adopt the snapshot
  RS-->>PEV: the new item's empty estimate form
```

## Screen flow

```mermaid
stateDiagram-v2
  [*] --> mode_select
  mode_select --> workspace : "Start collaborative estimation" · mode=live · role=facilitator
  mode_select --> workspace : "Start single-user mode" · mode=manual
  mode_select --> join : "Join a collaborative session"
  join --> estimate : Join · role=participant
  estimate --> mode_select : Leave
  estimate --> mode_select : no live session
  estimate --> workspace : role=facilitator
  workspace --> summary : Summary
  summary --> workspace : Back to item
```

The screens are described in the domain [screen-flow](../../domain/concepts/screen-flow.md).
Each state is a route ([ADR-006](../adr/006-router-adoption.md)):

| Screen | Route |
|---|---|
| Mode selection | `/` |
| Workspace | `/workspace` |
| Join | `/join` |
| Participant estimate | `/estimate` |
| Summary | `/summary` |
| Connection diagnosis, outside the screen flow ([connection-diagnosis](connection-diagnosis.md)) | `/diagnosis` |
| anything else | redirects to `/` |

- **Guards**<br>
  Workspace, Participant estimate, Mode selection and Join check on mount whether the
  current role and session belong there, all through `screenAccessFor`
  (`src/domain/screenAccess.ts`). The diagram draws only the Participant estimate's two
  redirects.
- **Reveal**<br>
  Not a screen of its own: it's a state of the Workspace.
- **State ids**<br>
  Written `mode_select` and so on, because Mermaid state ids can't contain `-` or `/`.
- **Save and Load**<br>
  Actions, not screens: Save sits in the Header on the Workspace and the Summary and in
  the Summary's own actions, Load on mode selection. Their wiring is in the
  [session-persistence](session-persistence.md) technical concept.

## Stores

Split four ways ([ADR-005](../adr/005-session-store-decomposition.md),
[ADR-013](../adr/013-live-round-state-by-role.md)): the **session store** holds the
session data, the **connection store** the live-connection state, and one **round store
per role** the round mechanics: the facilitator's holds each item's round, a
participant's its view of the active round. No store reads or writes another.

**Public view**<br>
The connection and round stores are exported read-only: only the live link, the role
components and the use cases change them. The session store exposes only simple setters; adding,
removing and reordering items go through a use case.

**Actions that span stores**<br>
Each store action changes only its own store. Starting, joining and leaving a live session
are use cases that combine the stores, and the session-lifecycle feature adds the
navigation.

```yaml
useSessionStore:            # application/stores/session.ts, only what Live mode adds or uses
  lifecycle: SessionLifecycle            # new | loaded | started | joined; mode selection sends a started session back to the Workspace
    sessionName: SessionName             # not in `new`; a participant (`joined`) takes the facilitator's from every snapshot
  unit: EstimationUnit                   # a participant takes the facilitator's from every snapshot
  Item:
    finalResult: AggregateResult | null  # the agreed range, stored on Finalize; Retry clears it
useConnectionStore:         # application/stores/connection.ts
  mode: manual | live                    # set on mode selection
  role: facilitator | participant        # Join makes it participant; always facilitator in Manual mode
  sessionCode: SessionCode | null        # the 6-character code, also the Trystero room id; null exactly in Manual mode
  myName: DisplayName | null             # required to join, never anonymous; null exactly in Manual mode
  participantId: ParticipantId | null    # a participant's stable per-browser id, the submission key; null for the facilitator
  connectionStatus: idle | connecting | connected | disconnected
  hasEverConnected: boolean              # latches on the first connected; tells a mid-session drop from a join still under way
  peerCount: number                      # connected peers, for the facilitator's strip
  participantNames: ParticipantNames     # DisplayName by ParticipantId, from announces; "Teammate N" until one arrives; reset on leave
useFacilitatorRoundStore:   # application/stores/facilitatorRound.ts, Live mode, facilitator only; empty in Manual mode
  rounds: ReadonlyMap<ItemId, FacilitatorRound>  # an item with no entry is in a fresh round: 0, open, nothing submitted
  FacilitatorRound:
    round: RoundNumber                   # from 0; Retry and Reopen move to the next; travels in the snapshot
    revealed: boolean                    # Reveal sets it, Retry or Reopen clears it
    submissions: Estimate[]              # this round's, one per participant; cleared by Retry or Reopen
useParticipantRoundStore:   # application/stores/participantRound.ts
  liveRound: LiveRound | null            # participant only, taken from the facilitator's snapshots
  LiveRound:
    item: { id, title, description }     # the facilitator's active item
    roster: RosterEntry[]                # values-free: who is in and who has submitted
    revealed: boolean
    submissions: Estimate[]              # the frozen set; always [] unless revealed (one type, RoundReveal)
    round: RoundNumber                   # a new round on the same item drops mySubmission
    mySubmission: Estimate | null        # this participant's own; kept only within its item and round
    finalResult: AggregateResult | null
```

**Which submissions count**<br>
Only those for the active item, before reveal or finalize, and with a matching `round`, so
a straggler can't seed the next round. The reveal panel reads `submissions`, not the wire
roster.

**A missed Retry**<br>
`round` lets a participant recognise a Retry even if it also missed the Reveal before it.

**Snapshot write order**<br>
The session store's name and unit are written first, then the round view, so the participant
round store never reads the connection store.

**Name pruning**<br>
On the facilitator, a departed participant's name is removed when its peer leaves, unless
another connection still backs that id (two tabs) or it already submitted this round.

## Known MVP gaps (accepted)

| Gap | Effect | Workaround |
|---|---|---|
| **No facilitator re-election** | If the facilitator disconnects mid-session, the session stalls | — |
| **Mode fixed at creation** | No switch between Live and Manual mode mid-session | — |
| **Unit changes aren't converted** | A mid-round unit change only re-labels values. Submitted numbers aren't converted, and participants aren't asked to re-enter | Treat the unit as set once per session |
| **No deep links** | There's no `/join/<code>` link; the code is shared some other way | — |
| **One id per browser** | Two tabs in the same browser share one `participantId` | The join screen warns against estimating from both |

## Specs

The `domain` specs are linked from the rules they check in the
[live-collaboration domain concept](../../domain/concepts/live-collaboration.md#rules).

| Spec | Test Level | Covers |
|---|---|---|
| [integration/participant-identity](../../../specs/live-session/integration/participant-identity.feature) | `integration` | The storage adapter keeps one participant id per browser, across reloads and tabs |
| [e2e/late-joiner](../../../specs/live-session/e2e/late-joiner.feature) | `e2e` | A late joiner lands on the correct view in the app |
