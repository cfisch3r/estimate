import type { CalendarDay } from './calendarDay'
import { datedSessionName, type SessionName } from './sessionName'
import type { ItemId } from './itemId'
import type { ParticipantId, ParticipantNames } from './participantId'
import { isFinalized } from './item'
import { buildRoster } from './roster'
import { FRESH_ROUND, roundFor, roundReveal } from './round'
import type { FacilitatorRound, Item, SessionSnapshot } from './types'
import type { EstimationUnit } from './estimate'

interface SnapshotInput {
  sessionName: SessionName | null
  unit: EstimationUnit
  items: readonly Item[]
  activeItemId: ItemId | null
  rounds: ReadonlyMap<ItemId, FacilitatorRound>
  participantNames: ParticipantNames
  /** participantIds with at least one live connection right now. */
  connectedParticipantIds: ReadonlySet<ParticipantId>
}

/** Facilitator: the live-session snapshot, computed fresh on demand — both as
 *  the payload of a change broadcast and as the answer to a participant's
 *  `requestSnapshot` pull. */
export function buildSessionSnapshot(input: SnapshotInput): SessionSnapshot {
  const active = input.items.find((item) => item.id === input.activeItemId) ?? null
  const round = active ? roundFor(input.rounds, active.id) : FRESH_ROUND
  return {
    currentItem: active
      ? { id: active.id, title: active.title, description: active.description }
      : null,
    sessionName: input.sessionName,
    unit: input.unit,
    ...roundReveal(round.revealed, round.submissions),
    round: round.round,
    roster: buildRoster(
      input.participantNames,
      round.submissions.map((s) => s.participantId),
      input.connectedParticipantIds,
    ),
    finalizedItemIds: input.items.filter(isFinalized).map((item) => item.id),
    finalResult: active?.finalResult ?? null,
  }
}

/** What counts as a change worth broadcasting: everything but the frozen
 *  submission values, which only ever change together with `revealed`/`roster`. */
export function snapshotChangeKey(snapshot: SessionSnapshot): string {
  return JSON.stringify({
    currentItem: snapshot.currentItem,
    sessionName: snapshot.sessionName,
    unit: snapshot.unit,
    revealed: snapshot.revealed,
    round: snapshot.round,
    roster: snapshot.roster,
    finalizedItemIds: snapshot.finalizedItemIds,
    finalResult: snapshot.finalResult,
  })
}

/** The session-level fields a participant takes from the facilitator's
 *  snapshot, which arrived on `arrivedOn`: its name, or the day's name when it
 *  carries none, and its unit, so participants estimate in the facilitator's
 *  unit, not their local default. Only a participant takes a snapshot: the
 *  facilitator's own session never hands one on. */
export function sessionFieldsFromSnapshot(
  snapshot: SessionSnapshot,
  arrivedOn: CalendarDay,
): {
  sessionName: SessionName
  unit: EstimationUnit
} {
  return {
    sessionName: snapshot.sessionName ?? datedSessionName(arrivedOn),
    unit: snapshot.unit,
  }
}
