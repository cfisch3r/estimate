import { create } from 'zustand'
import type { Estimate } from '../../domain/estimate'
import type { ItemId } from '../../domain/itemId'
import { acceptRemoteEstimate, nextRound, roundFor } from '../../domain/round'
import type { FacilitatorRound, Item } from '../../domain/types'

/** The live rounds the facilitator runs, one per item that has had one
 *  (ADR-013). An item without an entry is on its fresh first round. */
export interface FacilitatorRoundStore {
  rounds: ReadonlyMap<ItemId, FacilitatorRound>

  /** Reveal the current round's estimates for `id` (1c -> 1d). */
  revealRound: (id: ItemId) => void
  /** Discard `id`'s submissions and start its next round (1d -> 1c). The
   *  caller clears the item's `finalResult` when reopening a finalized item. */
  retryRound: (id: ItemId) => void
  /** Record an incoming targeted submission for the `active` item; one for
   *  another item, a revealed or finalized one, or a stale round is dropped. */
  applyRemoteEstimate: (
    active: Item | undefined,
    itemId: ItemId,
    estimate: Estimate,
    round: number,
  ) => void
  clear: () => void
}

function withRound(
  rounds: ReadonlyMap<ItemId, FacilitatorRound>,
  id: ItemId,
  round: FacilitatorRound,
): ReadonlyMap<ItemId, FacilitatorRound> {
  return new Map(rounds).set(id, round)
}

export const useFacilitatorRoundStore = create<FacilitatorRoundStore>((set) => ({
  rounds: new Map(),

  revealRound: (id) =>
    set((state) => ({
      rounds: withRound(state.rounds, id, {
        ...roundFor(state.rounds, id),
        revealed: true,
      }),
    })),

  retryRound: (id) =>
    set((state) => ({
      rounds: withRound(state.rounds, id, nextRound(roundFor(state.rounds, id))),
    })),

  applyRemoteEstimate: (active, itemId, estimate, round) =>
    set((state) => {
      if (!active) return {}
      const next = acceptRemoteEstimate(
        active,
        roundFor(state.rounds, active.id),
        itemId,
        estimate,
        round,
      )
      return next ? { rounds: withRound(state.rounds, active.id, next) } : {}
    }),

  clear: () => set({ rounds: new Map() }),
}))
