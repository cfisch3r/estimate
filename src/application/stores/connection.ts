import { create } from 'zustand'
import {
  facilitatorStart,
  participantJoin,
  withConnectionStatus,
} from '../../domain/connection'
import type { DisplayName } from '../../domain/displayName'
import type { LiveConnectionStatus, SessionMode, SessionRole } from '../../domain/types'

export interface ConnectionStore {
  mode: SessionMode
  role: SessionRole
  sessionId: string | null
  /** Null until a live session is started or joined. */
  myName: DisplayName | null
  /** Stable per-browser id for this participant (persisted in `localStorage`, reused
   *  across joins/reconnects), used as the submission key. */
  participantId: string
  connectionStatus: LiveConnectionStatus
  /** Whether this client has reached at least one peer since joining the current
   *  session. Distinguishes "still trying to get in" from "was in, lost it" —
   *  the tracker can't, because it is rebuilt from scratch on every reconnect. */
  hasEverConnected: boolean
  peerCount: number
  /** Display names for every announced client in the session, keyed by the same
   *  `participantId` submissions carry. Seeded with this client's own entry on
   *  join; filled from peers' `announce` messages. */
  participantNames: Record<string, DisplayName>

  setConnectionStatus: (status: LiveConnectionStatus) => void
  setPeerCount: (count: number) => void
  /** Record a peer's (or own) `participantId -> display name` mapping. */
  applyParticipantName: (participantId: string, name: DisplayName) => void
  /** Facilitator: forget a departed peer's display name once its connection drops. */
  removeParticipant: (participantId: string) => void
  startCollaborative: (sessionCode: string) => void
  /** Returns the session code the join accepted (normalised), or `null` when
   *  the join did not proceed, so a caller composing this with another store's
   *  reset (e.g. `useJoinLiveSession` clearing the round view) doesn't do so on
   *  a no-op call, and opens the link with the code the store holds. */
  joinLiveSession: (
    sessionCode: string,
    name: string,
    participantId: string,
  ) => string | null
  leaveLiveSession: () => void
}

/** The connection fields that are state rather than actions. */
export type ConnectionState = Pick<
  ConnectionStore,
  | 'mode'
  | 'role'
  | 'sessionId'
  | 'myName'
  | 'participantId'
  | 'connectionStatus'
  | 'hasEverConnected'
  | 'peerCount'
  | 'participantNames'
>

const CONNECTION_DEFAULTS = {
  mode: 'manual',
  role: 'facilitator',
  sessionId: null,
  myName: null,
  participantId: '',
  connectionStatus: 'idle',
  hasEverConnected: false,
  peerCount: 0,
  participantNames: {},
} as const satisfies ConnectionState

export const useConnectionStore = create<ConnectionStore>((set) => ({
  ...CONNECTION_DEFAULTS,

  setConnectionStatus: (status) => set((state) => withConnectionStatus(state, status)),

  setPeerCount: (count) => set({ peerCount: count }),

  applyParticipantName: (participantId, name) =>
    set((state) => ({
      participantNames: { ...state.participantNames, [participantId]: name },
    })),

  removeParticipant: (participantId) =>
    set((state) => {
      const { [participantId]: _removed, ...rest } = state.participantNames
      return { participantNames: rest }
    }),

  startCollaborative: (sessionCode) => set(facilitatorStart(sessionCode)),

  joinLiveSession: (sessionCode, name, participantId) => {
    const entry = participantJoin(sessionCode, name, participantId)
    if (entry === null) return null
    set(entry)
    return entry.sessionId
  },

  leaveLiveSession: () => {
    set({ ...CONNECTION_DEFAULTS })
    // The other two stores are cleared alongside this by the composer hooks in
    // application/useCases, not here: the stores stay independent of each other
    // (see ADR-005).
  },
}))
