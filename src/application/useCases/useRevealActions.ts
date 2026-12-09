import type { ItemId } from '../../domain/itemId'
import type { ActionResult } from '../../domain/estimate'
import { canFinalizeLive, roundFor } from '../../domain/round'
import { useFacilitatorRoundStore, useSessionStore } from '../stores'
import { finalizeWith } from './finalizeWith'

interface RevealActions {
  reveal: () => void
  retry: () => void
  finalize: () => ActionResult
}

/** The facilitator's reveal use case for one item: the reveal / retry / finalize
 *  actions bound to it.
 *
 *  Reveal and Retry are local store mutations only — the store subscription in
 *  the facilitator role broadcasts the resulting snapshot (revealed / round changed)
 *  to participants, so there is no separate wire event to send from here.
 *
 *  Finalize aggregates the round's collected submissions here, then hands the
 *  store the computed result — the store only holds state. */
export function useRevealActions(itemId: ItemId): RevealActions {
  const revealRound = useFacilitatorRoundStore((s) => s.revealRound)
  const retryRound = useFacilitatorRoundStore((s) => s.retryRound)
  const setFinalResult = useSessionStore((s) => s.setFinalResult)

  return {
    reveal: () => revealRound(itemId),
    retry: () => {
      // finalResult first: each store write broadcasts a snapshot, and a new
      // round that still carried the old result would read as finalized earlier.
      setFinalResult(itemId, null)
      retryRound(itemId)
    },
    finalize: () => {
      // Read the round at call time, not from the render closure, so a
      // submission that landed since the last render is still aggregated.
      const current = useSessionStore.getState().items.find((i) => i.id === itemId)
      if (!current) return { ok: false, error: 'Unknown item.' }
      const round = roundFor(useFacilitatorRoundStore.getState().rounds, itemId)
      const allowed = canFinalizeLive(round)
      if (!allowed.ok) return allowed
      return finalizeWith(current.id, round.submissions)
    },
  }
}
