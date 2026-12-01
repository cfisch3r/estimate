# Peer Transport — Technical Concept

How the browsers in a live session reach each other, and what they may send.
[collaboration-mode](collaboration-mode.md) describes the session built on top of it;
[connection-diagnosis](connection-diagnosis.md) records what happens here.

## Connection state machine

Mirrored from the connection tracker in `adapters/network` into `useConnectionStore`'s
`connectionStatus`:

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> connecting : connect(code)
  connecting --> connected : facilitator link confirmed (participant) / first peer joins (facilitator)
  connected --> connecting : facilitator link lost (participant) / last peer leaves (facilitator)
  connecting --> disconnected : onJoinError (relay unreachable)
  disconnected --> connecting : Retry
```

**Role-asymmetric**<br>
A facilitator is `connected` with any peer; a participant only once the facilitator's own
`announce` arrives. Reaching another participant isn't enough. The state rules hold a
participant at `connecting` until then, so the Join screen can tell "still trying" apart
from "reached someone, but not the facilitator"
([ADR-003](../adr/003-session-reliability-model.md), "Role-asymmetric link state").

**`disconnected` means the join failed**<br>
Only a join error produces it. The Join screen shows a failure banner. The facilitator's
strip shows a `Disconnected` tag and **Reconnect**, which rejoins the whole room rather
than repairing one link. Both offer "Show diagnosis" (see
[connection-diagnosis](connection-diagnosis.md)).

**No peers is not a status**<br>
A participant who closed the tab looks the same here as a broken link, so treating an
empty room as a fault would label a facilitator's normal end of session "Disconnected".

### What the participant is told (`useConnectionPhase`)

The participant isn't shown the connection status itself. `useConnectionPhase` turns "the
connection is down" into a phase, with a grace period, because a dropped link usually
rebuilds itself (see [Why connections drop](#why-connections-drop)):

```mermaid
stateDiagram-v2
  [*] --> ok
  ok --> reconnecting : reached the session, now holds no peers
  reconnecting --> ok : a peer returns (the usual outcome)
  reconnecting --> lost : still none after RECONNECT_GRACE_MS (15s)
  lost --> ok : a peer returns
```

| Phase | Shown | Action offered |
|---|---|---|
| `ok` | nothing | — |
| `reconnecting` | a quiet spinner | none: the transport is already retrying |
| `lost` | a problem banner | Reconnect, Show diagnosis |

| Used for | "Down" means | After the grace period |
|---|---|---|
| A drop mid-session | `hasEverConnected && peerCount === 0` | "Session connection lost" banner |
| The initial join | joined, but still `connecting` | "Couldn't reach the session" banner, with Retry and Show diagnosis |

**Why `hasEverConnected`**<br>
`connect()` builds a fresh tracker, so keying off its status would clear the alarm the
moment Reconnect is pressed, hiding a rejoin that never succeeds.

### Why connections drop

No backend means every peer's browser must find a working network path straight to
every other peer's browser — hard, because most browsers sit behind a router doing
**NAT** (Network Address Translation), which hides their real address from the
internet. Establishing and then policing that path is what causes almost every
"connection loss" report.

- **Lane**: one side's private network
- **Dashed box**: third-party infrastructure
- **Solid line**: a request we make
- **Dotted line**: an asynchronous exchange
- **Thick line**: the direct peer path we want

```mermaid
flowchart TD
  subgraph facnet["FACILITATOR'S NETWORK"]
    FB["Facilitator's browser<br/>[WebRTC peer]"]
    FNAT["Home/office router<br/>[NAT]"]
  end
  subgraph parnet["PARTICIPANT'S NETWORK"]
    PNAT["Home/office router<br/>[NAT]"]
    PB["Participant's browser<br/>[WebRTC peer]"]
  end

  Sig["Nostr relay<br/>[Public signalling relay]"]
  Stun["STUN server<br/>[Public, free]"]
  Turn["TURN relay<br/>[Not configured — MVP gap]"]

  FB -->|"1 ask my public address"| Stun
  PB -->|"1 ask my public address"| Stun
  FB <-.->|"2 exchange addresses (offer/answer)"| Sig
  PB <-.->|"2 exchange addresses (offer/answer)"| Sig
  FB ==>|"3 direct path, if NAT allows it"| FNAT
  FNAT ==> PNAT
  PNAT ==> PB
  FB -.->|"3b if direct fails"| Turn
  Turn -.-> PB

  classDef net fill:#DDD6FE,stroke:#7C3AED,color:#2E1065
  classDef shell  fill:#FEF08A,stroke:#CA8A04,color:#422006
  classDef ext fill:#FFEDD5,stroke:#EA580C,color:#3F1D0B,stroke-dasharray:5 4
  classDef gap fill:#FEE2E2,stroke:#DC2626,color:#450A0A,stroke-dasharray:5 4

  class FB,FNAT,PNAT,PB net
  class Sig,Stun ext
  class Turn gap

  style facnet fill:#F5F3FF,stroke:#7C3AED,stroke-width:2px,color:#14171f
  style parnet fill:#F5F3FF,stroke:#7C3AED,stroke-width:2px,color:#14171f
```

| Box | Role |
|---|---|
| **Nostr relay** | Carries each side's candidate addresses to the other so they can find each other. Signalling only — no session data ever passes through it. |
| **STUN server** | Answers "what does my address look like from outside this router?" Discovery only; it does not carry traffic. |
| **TURN relay** | Would carry the traffic itself when no direct path can be found. Not configured — this is the MVP gap. |

Steps 1–3 above are what the browsers call **ICE** (Interactive Connectivity
Establishment): try every known address until one pair connects. Three things go wrong in
practice:

| Cause | What happens | Remedy |
|---|---|---|
| **No TURN relay** | Peers behind a strict ("symmetric") NAT can't reach each other at all. That's common on corporate networks, mobile carriers and some public Wi-Fi | Manual mode today; a TURN relay is the real fix (see [Known MVP gaps](#known-mvp-gaps-accepted)) |
| **A path breaks**: a laptop lid closed, a Wi-Fi ↔ cellular handoff, a router hiccup | The browser waits 5 s, then closes the connection. There is no ICE restart | Trystero rebuilds it. Every peer re-announces itself about every 5.3 s (`announceIntervalMs = 5333` in `@trystero-p2p/core`), so the link comes back by itself within 5–10 s, as long as the relays are reachable and a direct path still works |
| **Both peers reconnect at once** ("glare") | Their two connection offers collide | Trystero resolves it with the standard perfect-negotiation pattern, and destroys the loser if both connections complete. App code does nothing |

**A session that stays broken after a blip**<br>
is a state problem, not a connection one, since the transport heals itself. A pulled
`syncState` snapshot and acknowledged submissions
([ADR-003](../adr/003-session-reliability-model.md)) bring the state back.

## Wire actions

Defined in `adapters/network/actions.ts`. A **request** is sent to one peer and answered;
a **message** is broadcast to the room.

| Action | Kind | From → to | Payload | Reply |
|---|---|---|---|---|
| `syncState` | message | facilitator → all | `SessionSnapshot`: `currentItem`, `finalizedItemIds`, `sessionName`, `unit`, `revealed`, `round`, a values-free `roster` (`{ participantId, submitted, connected }[]`), the active item's `finalResult`, and the frozen `submissions` once revealed | — |
| `announce` | message | every client → all | `{ participantId, name }`, kept off the `Estimate` type | — |
| `submitEstimate` | request | participant → facilitator's peer | `{ itemId, round, estimate }` | `EstimateAck` (`{ ok: true }`), or a rejection on a malformed estimate or a peer that takes none |
| `requestSnapshot` | request | participant → facilitator's peer | none | the current `SessionSnapshot`, or a rejection from a peer without a responder |

Both requests time out after 800 ms. A failed request rejects with a typed `error.kind` —
`timeout`, `disconnected` or `aborted` — that the shared retry policy keys on (see the estimate round in
[collaboration-mode](collaboration-mode.md)).
`finalResult` may travel before a reveal, since it holds no one's own values.

## Trust boundary

Every inbound peer message is untrusted. Estimates, units and final results go through
`adapters/network/wireParse.ts`, the one anti-corruption boundary between peer input and
the domain, so the UI only ever sees validated `Estimate` values.

| Action | Rejected unless | Repaired when missing or malformed |
|---|---|---|
| `submitEstimate` | It's an `{ itemId, estimate }` envelope whose estimate passes `createEstimate`. A failure rejects the request; our own clients never send one, so it means a bug | An empty `itemId` is read as an estimate under an empty item id. A missing `round` stays `undefined`, so an older build's submission skips the round check instead of counting as round 0 |
| `syncState` | `currentItem` and `finalizedItemIds` have the right shape | `unit` → `days`, `revealed` → `false`, `round` → `0`, `finalResult` → `null` (a rule-breaking one is logged), `sessionName` → `''`. A malformed roster entry or submission is dropped on its own, not the whole snapshot |
| `announce` | It has a non-empty `participantId` and a name that's non-empty after trimming | The name is trimmed |

**Right sender**<br>
Each role's session takes only its role's messages. A participant's session tracks the
facilitator's peer: the first connected peer that announced the facilitator's participant
id. It takes `syncState` only from that peer and sends its requests only to it; while that
peer is unknown, the requests are rejected as `disconnected`. A second peer announcing the
same id takes over only once every earlier one has left, as with a reloaded facilitator
tab, so it's ignored while the facilitator is connected.

**Unproven announce**<br>
Nothing proves the announce: a peer that claims the id first, or while the facilitator is
gone, becomes the facilitator's peer (see [Known MVP gaps](#known-mvp-gaps-accepted)).

## Connection diagnosis

What a browser records about its live-session connections, and the report a tester sends
from it, has its own concept: [connection-diagnosis](connection-diagnosis.md).

## Known MVP gaps (accepted)

| Gap | Effect | Workaround |
|---|---|---|
| **No TURN relay** | Peers behind a strict ("symmetric") NAT can't connect at all. TURN is also the only lever left on how often links drop | Manual mode. An automatic retry in our own code isn't needed: Trystero already rebuilds dropped links (see [Why connections drop](#why-connections-drop)) |
| **No peer-identity binding** | `submitEstimate` and `announce` are keyed on the `participantId` in the message, not on the sending peer. A hostile participant could submit or rename under someone else's id, or claim the facilitator's id first, or while the facilitator is gone. Trystero's encryption keeps outsiders out, but not a malicious participant | Names are shape-checked and length-capped (`MAX_ANNOUNCE_NAME_LENGTH`), not authenticated |

## Specs

| Spec | Test Level | Covers |
|---|---|---|
| [integration/facilitator-snapshots](../../../specs/live-session/integration/facilitator-snapshots.feature) | `integration` | A participant's session takes snapshots only from the facilitator's peer, keeps that peer while a second one claims to be the facilitator, and sends its estimate and snapshot request to it |
| [integration/late-joiner](../../../specs/live-session/integration/late-joiner.feature) | `integration` | A browser joining a long-running session connects to every browser already in it |
