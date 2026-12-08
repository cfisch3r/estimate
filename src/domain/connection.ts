import { FACILITATOR_DISPLAY_NAME, type DisplayName } from './displayName'
import { FACILITATOR_PARTICIPANT_ID } from './participantId'
import type {
  ConnectionStatus,
  LiveConnectionStatus,
  ParticipantAnnounce,
  SessionMode,
  SessionRole,
} from './types'

/** Outside Live mode a client has no session and no name; in it, both. */
export type SessionMembership =
  | { mode: 'manual'; sessionId: null; myName: null }
  | { mode: 'live'; sessionId: string; myName: DisplayName }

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
  role: SessionRole
  participantNames: Record<string, DisplayName>
  connectionStatus: LiveConnectionStatus
  hasEverConnected: boolean
  peerCount: number
}

/** Session codes are shared out of band, so tolerate stray whitespace and case. */
function normalizeSessionCode(raw: string): string {
  return raw.trim().toUpperCase()
}

/** The connection state of a facilitator who has just started a live session. */
export function facilitatorStart(sessionCode: string): ConnectionEntry {
  return {
    mode: 'live',
    role: 'facilitator',
    sessionId: sessionCode,
    myName: FACILITATOR_DISPLAY_NAME,
    participantNames: { [FACILITATOR_PARTICIPANT_ID]: FACILITATOR_DISPLAY_NAME },
    connectionStatus: 'connecting',
    hasEverConnected: false,
    peerCount: 0,
  }
}

export function hasSessionCode(sessionCode: string): boolean {
  return normalizeSessionCode(sessionCode).length > 0
}

/** The connection state of a participant joining `sessionCode` as `name`, or
 *  `null` when there is no code. */
export function participantJoin(
  sessionCode: string,
  name: DisplayName,
  participantId: string,
): (ConnectionEntry & { participantId: string }) | null {
  const code = normalizeSessionCode(sessionCode)
  if (code.length === 0) return null
  return {
    mode: 'live',
    role: 'participant',
    sessionId: code,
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

/** The facilitator broadcasts the session snapshot only while it is hosting a
 *  live session that has a code. */
export function shouldBroadcastSnapshot(
  mode: SessionMode,
  role: SessionRole,
  sessionId: string | null,
): boolean {
  return mode === 'live' && role === 'facilitator' && Boolean(sessionId)
}

/** Which `participantId -> display name` a client announces to its peers, or
 *  `null` when it has nothing to announce (not live, or no id yet).
 *  The facilitator announces under the reserved facilitator id. */
export function participantAnnounceFor(
  connection: SessionMembership & { role: SessionRole; participantId: string },
): ParticipantAnnounce | null {
  if (connection.mode !== 'live') return null
  const participantId =
    connection.role === 'facilitator'
      ? FACILITATOR_PARTICIPANT_ID
      : connection.participantId
  if (participantId.length === 0) return null
  return { participantId, name: connection.myName }
}
