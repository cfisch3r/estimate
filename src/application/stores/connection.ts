import type { ParticipantId } from '../../domain/participantId'
import { create } from 'zustand'
import {
  facilitatorStart,
  participantJoin,
  withConnectionStatus,
} from '../../domain/connection'
import type { SessionMembership } from '../../domain/connection'
import type { DisplayName } from '../../domain/displayName'
import type { SessionCode } from '../../domain/sessionCode'
import type { LiveConnectionStatus, SessionRole } from '../../domain/types'

interface ConnectionFields {
  role: SessionRole
  /** Stable per-browser id for this participant (persisted in `localStorage`, reused
   *  across joins/reconnects), used as the submission key. */
  participantId: ParticipantId | null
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
}

export type ConnectionState = SessionMembership & ConnectionFields

interface ConnectionActions {
  setConnectionStatus: (status: LiveConnectionStatus) => void
  setPeerCount: (count: number) => void
  /** Record a peer's (or own) `participantId -> display name` mapping. */
  applyParticipantName: (participantId: ParticipantId, name: DisplayName) => void
  /** Facilitator: forget a departed peer's display name once its connection drops. */
  removeParticipant: (participantId: ParticipantId) => void
  startCollaborative: (sessionCode: SessionCode) => void
  joinLiveSession: (
    sessionCode: SessionCode,
    name: DisplayName,
    participantId: ParticipantId,
  ) => void
  leaveLiveSession: () => void
}

export type ConnectionStore = ConnectionState & ConnectionActions

const CONNECTION_DEFAULTS = {
  mode: 'manual',
  role: 'facilitator',
  sessionCode: null,
  myName: null,
  participantId: null,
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

  joinLiveSession: (sessionCode, name, participantId) =>
    set(participantJoin(sessionCode, name, participantId)),

  leaveLiveSession: () => {
    set({ ...CONNECTION_DEFAULTS })
    // The other two stores are cleared alongside this by the composer hooks in
    // application/useCases, not here: the stores stay independent of each other
    // (see ADR-005).
  },
}))
