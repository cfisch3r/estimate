import { FACILITATOR_DISPLAY_NAME, type DisplayName } from './displayName'
import {
  FACILITATOR_PARTICIPANT_ID,
  type ParticipantId,
  type ParticipantNames,
} from './participantId'
import type { SessionCode } from './sessionCode'
import type {
  ConnectionStatus,
  LiveConnectionStatus,
  ParticipantAnnounce,
  SessionMode,
  SessionRole,
} from './types'

/** Outside Live mode a client is the facilitator, with no session and no name;
 *  in it, both. Only a participant has an id of its own: the facilitator
 *  records under the reserved facilitator id (see `ownParticipantId`). */
export type SessionMembership =
  | {
      mode: 'manual'
      role: 'facilitator'
      sessionCode: null
      myName: null
      participantId: null
    }
  | {
      mode: 'live'
      role: 'facilitator'
      sessionCode: SessionCode
      myName: DisplayName
      participantId: null
    }
  | {
      mode: 'live'
      role: 'participant'
      sessionCode: SessionCode
      myName: DisplayName
      participantId: ParticipantId
    }

/** The id this client's own estimates and announce are recorded under. */
export function ownParticipantId(membership: SessionMembership): ParticipantId {
  return membership.role === 'participant'
    ? membership.participantId
    : FACILITATOR_PARTICIPANT_ID
}

/** For a participant, the link can report `'connected'` the instant it
 *  reaches ANY peer — including another participant, never the facilitator.
 *  Only once the facilitator's own peerId is confirmed (via its `announce`)
 *  is a participant actually "in" the session; until then this holds it at
 *  `'connecting'`, the same state used before any peer at all has joined. A
 *  facilitator's status passes through unchanged — it already means "at
 *  least one peer is here" for that role. */
export function deriveConnectionStatus(
  role: SessionRole,
  linkStatus: ConnectionStatus,
  hasFacilitatorLink: boolean,
): ConnectionStatus {
  if (role === 'participant' && linkStatus === 'connected' && !hasFacilitatorLink) {
    return 'connecting'
  }
  return linkStatus
}

/** The connection state a live-session start or join sets. Everything else about the
 *  connection (peer count, status transitions) is written as the link evolves. */
export type ConnectionEntry = Extract<SessionMembership, { mode: 'live' }> & {
  participantNames: ParticipantNames
  connectionStatus: LiveConnectionStatus
  hasEverConnected: boolean
  peerCount: number
}

/** The connection state of a facilitator who has just started a live session. */
export function facilitatorStart(sessionCode: SessionCode): ConnectionEntry {
  return {
    mode: 'live',
    role: 'facilitator',
    sessionCode: sessionCode,
    myName: FACILITATOR_DISPLAY_NAME,
    participantId: null,
    participantNames: { [FACILITATOR_PARTICIPANT_ID]: FACILITATOR_DISPLAY_NAME },
    connectionStatus: 'connecting',
    hasEverConnected: false,
    peerCount: 0,
  }
}

export function participantJoin(
  sessionCode: SessionCode,
  name: DisplayName,
  participantId: ParticipantId,
): ConnectionEntry {
  return {
    mode: 'live',
    role: 'participant',
    sessionCode: sessionCode,
    myName: name,
    participantId,
    participantNames: { [participantId]: name },
    connectionStatus: 'connecting',
    hasEverConnected: false,
    peerCount: 0,
  }
}

/** Record a new link status. `hasEverConnected` latches true the first time the
 *  link reports connected, so "still trying to get in" stays distinguishable
 *  from "was in, lost it". */
export function withConnectionStatus(
  previous: { hasEverConnected: boolean },
  status: LiveConnectionStatus,
): { connectionStatus: LiveConnectionStatus; hasEverConnected: boolean } {
  return {
    connectionStatus: status,
    hasEverConnected: previous.hasEverConnected || status === 'connected',
  }
}

export function shouldBroadcastSnapshot(mode: SessionMode, role: SessionRole): boolean {
  return mode === 'live' && role === 'facilitator'
}

/** Which `participantId -> display name` a client announces to its peers, or
 *  `null` outside Live mode, where there is no one to announce to. */
export function participantAnnounceFor(
  connection: SessionMembership,
): ParticipantAnnounce | null {
  if (connection.mode !== 'live') return null
  return { participantId: ownParticipantId(connection), name: connection.myName }
}
