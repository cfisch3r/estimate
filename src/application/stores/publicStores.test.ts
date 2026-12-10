import { describe, expect, expectTypeOf, it } from 'vitest'
import { useConnectionStore as internalConnection } from './connection'
import { useFacilitatorRoundStore as internalFacilitatorRound } from './facilitatorRound'
import { useParticipantRoundStore as internalParticipantRound } from './participantRound'
import { useSessionStore as internalSession } from './session'
import {
  useConnectionStore,
  useFacilitatorRoundStore,
  useParticipantRoundStore,
  useSessionStore,
  type PublicConnectionStore,
  type PublicFacilitatorRoundStore,
  type PublicParticipantRoundStore,
  type PublicSessionStore,
} from './publicStores'

describe('public store views', () => {
  it('are the same stores the use cases, the live link and the role components write to', () => {
    expect(useConnectionStore).toBe(internalConnection)
    expect(useFacilitatorRoundStore).toBe(internalFacilitatorRound)
    expect(useParticipantRoundStore).toBe(internalParticipantRound)
    expect(useSessionStore).toBe(internalSession)
  })

  // These are exact key lists on purpose: widening what the UI can see of a store
  // has to come with a change here (ADR-009).
  it('expose the session state and only the trivial field setters', () => {
    expectTypeOf<keyof PublicSessionStore>().toEqualTypeOf<
      | 'lifecycle'
      | 'unit'
      | 'items'
      | 'activeItemId'
      | 'setSessionName'
      | 'setUnit'
      | 'selectItem'
      | 'setItemTitle'
      | 'setItemNotes'
      | 'setItemDescription'
    >()
  })

  it('expose the connection state and no actions', () => {
    expectTypeOf<keyof PublicConnectionStore>().toEqualTypeOf<
      | 'mode'
      | 'role'
      | 'sessionCode'
      | 'myName'
      | 'participantId'
      | 'connectionStatus'
      | 'hasEverConnected'
      | 'peerCount'
      | 'participantNames'
    >()
  })

  it('expose the round views and no actions', () => {
    expectTypeOf<keyof PublicFacilitatorRoundStore>().toEqualTypeOf<'rounds'>()
    expectTypeOf<keyof PublicParticipantRoundStore>().toEqualTypeOf<'liveRound'>()
  })

  it('offer reads only: no setState, so state cannot be written around the use cases', () => {
    expectTypeOf(useSessionStore).not.toHaveProperty('setState')
    expectTypeOf(useConnectionStore).not.toHaveProperty('setState')
    expectTypeOf(useFacilitatorRoundStore).not.toHaveProperty('setState')
    expectTypeOf(useParticipantRoundStore).not.toHaveProperty('setState')
    expectTypeOf(useSessionStore).toHaveProperty('getState')
    expectTypeOf(useSessionStore).toHaveProperty('subscribe')
  })
})
