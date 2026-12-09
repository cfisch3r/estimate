import type { ItemId } from './itemId'
import type { ActionResult, Estimate } from './estimate'
import { isFinalized } from './item'
import type {
  FacilitatorRound,
  Item,
  LiveRound,
  RoundReveal,
  SessionSnapshot,
} from './types'

/** The round of an item that has none yet: the first, open, with nothing
 *  submitted. One shared value, so a store selector returning it is stable. */
export const FRESH_ROUND: FacilitatorRound = Object.freeze({
  round: 0,
  revealed: false,
  submissions: [],
}) as FacilitatorRound

export function roundFor(
  rounds: ReadonlyMap<ItemId, FacilitatorRound>,
  itemId: ItemId,
): FacilitatorRound {
  return rounds.get(itemId) ?? FRESH_ROUND
}

/** A round's reveal state; the submissions are kept only once it is revealed. */
export function roundReveal(revealed: boolean, submissions: Estimate[]): RoundReveal {
  return revealed ? { revealed: true, submissions } : { revealed: false, submissions: [] }
}

/** Upsert `next` into `list` keyed by participantId — last write wins, insertion
 *  order (and thus submission order) preserved for existing entries. */
export function upsertByParticipant(list: Estimate[], next: Estimate): Estimate[] {
  const index = list.findIndex((e) => e.participantId === next.participantId)
  if (index === -1) return [...list, next]
  const copy = [...list]
  copy[index] = next
  return copy
}

/** Whether the facilitator may finalize `item` in a live session: only once its
 *  round is revealed, so the group has seen what it records. This is also what
 *  lets `livePhaseOf` read "finalized, not revealed" as "finalized before the
 *  load" — a live session can never produce that state itself. */
export function canFinalizeLive(round: Pick<FacilitatorRound, 'revealed'>): ActionResult {
  return round.revealed ? { ok: true } : { ok: false, error: 'Reveal the round first.' }
}

/** Whether `current` is a new round of the same item as `previous`: a Retry
 *  or a Reopen bumps the round, moving to another item does not count. */
export function isNewRound(
  previous: { itemId: ItemId; round: number },
  current: { itemId: ItemId; round: number },
): boolean {
  return previous.itemId === current.itemId && previous.round !== current.round
}

/** The round after a Retry: its submissions discarded, back to waiting. Also
 *  used, behind a confirm step in the UI, to reopen an already-finalized item,
 *  whose `finalResult` the caller clears so a stale range doesn't linger next to
 *  the new round. Bumping `round` is what lets a participant that reconnects
 *  after missing both the Reveal and this Retry tell the new round apart from
 *  the old one (ADR-003, "Versioned rounds"). */
export function nextRound(current: FacilitatorRound): FacilitatorRound {
  return { round: current.round + 1, revealed: false, submissions: [] }
}

/** The active item's round after an incoming targeted estimate, or `null` when
 *  the estimate must be dropped.
 *
 *  Facilitator-only: `sendEstimate` targets the facilitator alone, so a
 *  participant never receives another peer's estimate (ADR-003, "Single owner").
 *  An estimate is recorded only if it is for the item the round is running on —
 *  a straggler for a just-finalized item must not seed the next round — and only
 *  while that round is still open: a late submission must not move a range the
 *  group has seen. */
export function acceptRemoteEstimate(
  active: Item | undefined,
  current: FacilitatorRound,
  itemId: ItemId,
  estimate: Estimate,
  round: number,
): FacilitatorRound | null {
  if (
    !active ||
    itemId !== active.id ||
    current.revealed ||
    isFinalized(active) ||
    // A round mismatch means this submission belongs to a round the participant
    // hasn't caught up past yet (a stale in-flight send from before a Retry).
    round !== current.round
  ) {
    return null
  }
  return { ...current, submissions: upsertByParticipant(current.submissions, estimate) }
}

/** The participant's round view after submitting their own (already valid)
 *  estimate, or `null` when there is no active round (the submit is a no-op). */
export function recordOwnSubmission(
  liveRound: LiveRound | null,
  estimate: Estimate,
): LiveRound | null {
  if (!liveRound) return null
  return { ...liveRound, mySubmission: estimate }
}

/** The participant's round view after adopting the facilitator's broadcast
 *  snapshot, or `null` when the facilitator has no active item. */
export function adoptSnapshot(
  previous: LiveRound | null,
  snapshot: SessionSnapshot,
): LiveRound | null {
  if (snapshot.currentItem === null) return null
  // A same-item snapshot whose round differs from what we last saw is a Retry —
  // whether or not we saw the Reveal in between. Drop the stale round-local state
  // so a peer doesn't sit in the waiting view for the new round. Retry always
  // bumps `round`, so this covers a missed Reveal and a missed Retry alike — see
  // ADR-003, "Versioned rounds".
  const carryOver =
    previous !== null &&
    previous.item.id === snapshot.currentItem.id &&
    previous.round === snapshot.round
  return {
    item: snapshot.currentItem,
    // The facilitator's snapshot is authoritative for reveal state (it's pulled on
    // every connect/reconnect, unlike a one-shot event), so a peer joining or
    // reconnecting mid-reveal lands on the revealed view and a peer that missed a
    // Retry is un-latched.
    ...roundReveal(snapshot.revealed, snapshot.submissions),
    round: snapshot.round,
    roster: snapshot.roster,
    mySubmission: carryOver ? previous.mySubmission : null,
    finalResult: snapshot.finalResult,
  }
}
