import { create } from 'zustand'
import type { Estimate } from '../../domain/estimate'
import { adoptSnapshot, recordOwnSubmission } from '../../domain/round'
import type { LiveRound, SessionSnapshot } from '../../domain/types'

/** A participant's view of the round the facilitator is running (ADR-013). */
export interface ParticipantRoundStore {
  /** Null until the facilitator's first snapshot names an active item. */
  liveRound: LiveRound | null

  /** Adopt the round part of the facilitator's broadcast state. Use
   *  `applyFacilitatorSnapshot` to apply a whole snapshot (name and unit too). */
  applyRoundSnapshot: (snapshot: SessionSnapshot) => void
  /** Record this client's own (already valid) estimate for the round. No-op
   *  when there is no active round. */
  submitEstimate: (estimate: Estimate) => void
  clear: () => void
}

export const useParticipantRoundStore = create<ParticipantRoundStore>((set) => ({
  liveRound: null,

  applyRoundSnapshot: (snapshot) =>
    set((state) => ({ liveRound: adoptSnapshot(state.liveRound, snapshot) })),

  submitEstimate: (estimate) =>
    set((state) => {
      const liveRound = recordOwnSubmission(state.liveRound, estimate)
      return liveRound ? { liveRound } : {}
    }),

  clear: () => set({ liveRound: null }),
}))
