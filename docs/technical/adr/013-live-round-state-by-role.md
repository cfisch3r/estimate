# ADR-013: Where a Live Round's State Lives

**Status:** Accepted
**Date:** 2026-12-09
**Related:** [005-session-store-decomposition.md](005-session-store-decomposition.md), [003-session-reliability-model.md](003-session-reliability-model.md), [009-architecture-style-fsd-vs-hexagonal-core.md](009-architecture-style-fsd-vs-hexagonal-core.md), [live-collaboration.md](../../domain/concepts/live-collaboration.md), [architecture-rules.md](../architecture-rules.md)

## Context

A live round has two sides. The facilitator holds each item's round: the submissions it
received, whether the round is revealed, and the round number that Retry bumps. A
participant holds a mirror of the active item's round, taken from the facilitator's
snapshot. Today the two sides live in different places, and neither place says which
role it belongs to:

- **The facilitator's round is on `Item`**<br>
  `Item.submissions`, `Item.revealed` and `Item.round` sit in the session store beside the
  item's content. They are always empty in Manual mode and on a participant's client; only
  comments say so.
- **The participant's mirror is in the round store**<br>
  `liveRound` is `null` on every client that isn't a participant; again, only a comment
  says so.
- **The round store writes the session store**<br>
  Reveal, Retry, Finalize and incoming estimates change `Item` fields, so the round store
  reads the session's items and writes them through `patchItem`. That is the one sanctioned
  exception to `store-vs-usecase` (ADR-005).

The use cases are already split by role: the facilitator role component and the reveal
actions on one side, the participant role component and the submit action on the other.
So are the UI slices: `reveal-results` is the facilitator's, the `participant-estimate`
page is the participant's. The question is where the round state goes once it leaves
`Item`, which keeps its content and `finalResult`.

## Options considered

| Option | Facilitator's rounds | Participant's mirror | Who knows the role |
|---|---|---|---|
| **A. One round store, a union by role** | Round store, `facilitator` variant | Round store, `participant` variant | Connection store and round store |
| **B. One round store per role** | Facilitator round store | Participant round store | Connection store only |
| **C. Rounds in the session store** | Session store, beside `items` | Participant round store | Connection store only |

In all three, `patchItem` and its exception go: `finalResult` is written by the session
store, and the use cases that already compose several stores do that write. The wire's
`SessionSnapshot` and the session file stay as they are.

### A. One round store, a union by role

The round store's state is `none | facilitator { rounds } | participant { liveRound }`.

- **For**<br>
  The type guarantees that a client holds only one role's round state.
- **Against**<br>
  The role is held twice, in the connection store's `role` and in the union's
  discriminant, kept in step by the use cases that set both. Every action needs a
  "no-op in the wrong role" check.

### B. One round store per role

A facilitator round store holds `rounds: ReadonlyMap<ItemId, FacilitatorRound>`; a
participant round store holds `liveRound: LiveRound | null`.

- **For**<br>
  Each store sits under its own role's use cases and UI slice, and its actions need no
  role check. The role stays in the connection store only. Each store's state is the
  role's own: an empty map or a `null` round means "no round yet", not "wrong role".
- **Against**<br>
  "Only one role's state at a time" is kept by the use cases that set the connection role
  (start collaborative, join and end each clear both stores), checked by their tests
  rather than by a type. Retry still writes two
  stores, through its use case: the next round in the facilitator round store, a cleared
  `finalResult` in the session store.

### C. Rounds in the session store

The session store holds `rounds: ReadonlyMap<ItemId, FacilitatorRound>` beside `items`;
the participant's mirror gets its own store, as in B.

- **For**<br>
  The session aggregate ([glossary](../../glossary.md)) already contains the rounds and their submissions, so
  this keeps the aggregate in one store. Retry becomes one atomic update: the next round
  and a cleared `finalResult` together. The facilitator's snapshot is built from one
  store, and the facilitator role subscribes to one store to broadcast, as it does today.
- **Against**<br>
  It reverses part of ADR-005's split: the session store grows by the round actions, and
  in Manual mode it carries a map that stays empty.

## Trade-offs

| Concern | A. Union by role | B. Store per role | C. Session store |
|---|---|---|---|
| One role's state at a time | By type | By use cases and tests | By use cases and tests |
| Role held | Twice | Once | Once |
| Role checks in actions | Every action | None | None |
| Retry | Two stores | Two stores | One store, atomic |
| Facilitator broadcast subscribes to | Session and round stores | Session and facilitator round stores | Session store |
| Session store | Content only | Content only | Content and rounds |
| Matches the split of use cases and slices | No: one store serves both roles | Yes | Participant only: facilitator rounds sit in the shared session store |

## Decision

**Option B**, one round store per role: a facilitator round store and a participant round
store. It removes the duplicated role and the per-action role checks, and it follows the
role split the use cases and UI slices already have.

Option C was the close alternative. It was not chosen because it puts state only the live
facilitator fills into the session store every client uses, which is the problem moving
the fields off `Item` sets out to fix. Its one atomic Retry does not outweigh that: Retry
already runs through a use case that can write both stores.

## Alternatives considered (summary)

| Option | Rejected because |
|---|---|
| A: one round store, a union by role | Holds the role twice, in the connection store and in the union, and every action needs a wrong-role check |
| C: rounds in the session store | Puts state only the live facilitator fills into the session store every client uses |

## Consequences

- **`Item` shrinks**<br>
  `Item` keeps `id`, `title`, `description`, `notes` and `finalResult`. An item with no
  round entry counts as a fresh round (round 0, open, nothing submitted), so an item
  finalized in a loaded file still reads as finalized before any live round starts on it.
- **The exception goes**<br>
  No store reads or writes another; `architecture-rules.md`, the glossary and ADR-005 drop
  the `patchItem` exception.
- **The composers keep one role's state**<br>
  Starting a collaborative session, joining one and ending a session each clear both round
  stores, beside setting the connection role; each composer's test checks it.
- **Docs follow**<br>
  The `Item` info model in [live-collaboration.md](../../domain/concepts/live-collaboration.md)
  loses its three Live-mode fields, and the round's fields get their own block.
