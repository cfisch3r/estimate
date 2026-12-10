import type { StoreApi } from 'zustand'
import { useConnectionStore as connectionStore, type ConnectionState } from './connection'
import {
  useFacilitatorRoundStore as facilitatorRoundStore,
  type FacilitatorRoundStore,
} from './facilitatorRound'
import {
  useParticipantRoundStore as participantRoundStore,
  type ParticipantRoundStore,
} from './participantRound'
import { useSessionStore as sessionStore, type SessionStore } from './session'

/** What the application barrel exposes of the stores to the UI: selectors,
 *  `getState` / `subscribe` and the session store's trivial field setters. The
 *  views have no `setState`, and every rule-bearing action, or one the live link
 *  and the role components own, is absent from the types, so calling one is a
 *  compile error (`ui-reads-views`, ADR-009). That keeps the facilitator's
 *  snapshots the only way remote state changes the local one (ADR-003).
 *
 *  Use cases, the live link and the role components import the full stores from
 *  `./stores`; tests that seed state use `application/testing`. */
export type ReadOnlyStore<T> = {
  (): T
  <U>(selector: (state: T) => U): U
} & Pick<StoreApi<T>, 'getState' | 'subscribe'>

export type PublicSessionStore = Pick<
  SessionStore,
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
>

export type PublicConnectionStore = ConnectionState

export type PublicFacilitatorRoundStore = Pick<FacilitatorRoundStore, 'rounds'>

export type PublicParticipantRoundStore = Pick<ParticipantRoundStore, 'liveRound'>

export const useSessionStore: ReadOnlyStore<PublicSessionStore> = sessionStore

export const useConnectionStore: ReadOnlyStore<PublicConnectionStore> = connectionStore

export const useFacilitatorRoundStore: ReadOnlyStore<PublicFacilitatorRoundStore> =
  facilitatorRoundStore

export const useParticipantRoundStore: ReadOnlyStore<PublicParticipantRoundStore> =
  participantRoundStore
