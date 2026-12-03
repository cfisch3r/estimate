import type { RoomErrorCode } from 'trystero'
import { createConnectionTracker } from './connection'
import { createTypedActions } from './actions'
import { createRecordingPeerConnection } from './recordingPeerConnection'
import type { DiagnosticsLog } from '../../application/ports/outbound/diagnosticsLog'
import type {
  FacilitatorSession,
  JoinSession,
  LiveSession,
  ParticipantSession,
} from '../../application/ports/outbound/networkTransport'
import { shortPeerId, shortenPeerIdsIn } from '../../domain/diagnosis/peerIds'
import type { DiagnosticEvent } from '../../domain/diagnosis/types'
import { FACILITATOR_PARTICIPANT_ID } from '../../domain/participantId'
import type { SessionSnapshot } from '../../domain/types'

/** Resolved once, at module init, via top-level await — not inside each join.
 *  A dynamic `import()` behind a build-time-constant condition is the pattern the
 *  wider ecosystem uses to keep test/dev-only code out of a production bundle
 *  (e.g. Mock Service Worker's own guarded-dynamic-import setup): once Vite inlines
 *  `import.meta.env.MODE` as a literal, an unreached `import()` call is ordinary
 *  dead code, so Rollup never emits that chunk — confirmed by bundle inspection,
 *  see ADR-007. Resolving it once here (rather than per join) keeps
 *  joining synchronous, so opening a live session through the live link stays
 *  synchronous too. */
const { joinSignalingRoom } =
  import.meta.env.MODE === 'e2e'
    ? await import('./signaling.wsRelay')
    : await import('./signaling')

export interface JoinSessionOptions {
  password?: string
  /** Where the connection diagnosis records Trystero's facts (issue #229). */
  diagnostics?: DiagnosticsLog
  /** The connection class Trystero builds its WebRTC connections from; the
   *  browser's own when unset. */
  rtcPolyfill?: typeof RTCPeerConnection
}

/** The join failures: the room errors that mark the session `disconnected`,
 *  the ones Trystero 0.26 reported as a join error, so the status the user sees
 *  is the same as before. Their text is the library's own, so the diagnosis
 *  keeps it. Every other room error is recorded by its code only and changes
 *  nothing else. */
const JOIN_FAILURES: ReadonlySet<RoomErrorCode> = new Set<RoomErrorCode>([
  'peer-connect-failed',
  'decrypt-failed',
  'handshake-failed',
])

/** Joins the Trystero room for a session. roomId = sessionId, the 6-char code from
 *  `generateSessionCode()` that the facilitator shares out of band (no deep link).
 *  Uses the Nostr signaling strategy per docs/technical/architecture.md (a test build swaps
 *  in a self-hosted relay instead — see ADR-007). What both roles share; each
 *  role's session adds its own messages on top. */
function openRoom(sessionId: string, options: JoinSessionOptions) {
  const connection = createConnectionTracker()
  // The port promises never to throw.
  const record = (event: DiagnosticEvent) => options.diagnostics?.record(event)

  const room = joinSignalingRoom(sessionId, {
    password: options.password,
    rtcPolyfill: options.rtcPolyfill,
  })

  const actions = createTypedActions(room)

  room.onError(({ code, message, peerId }) => {
    const peer = peerId ? { peer: shortPeerId(peerId) } : {}
    if (!JOIN_FAILURES.has(code)) {
      record({ kind: 'room-error', code, ...peer })
      return
    }
    record({
      kind: 'join-error',
      error: shortenPeerIdsIn(message, peerId ? [peerId] : []),
      ...peer,
    })
    connection.handleJoinError()
  })
  room.onPeerJoin(({ peerId }) => {
    // Trystero may report a peer it already reported; the tracker ignores that.
    if (!connection.getState().peerIds.includes(peerId)) {
      record({ kind: 'peer-join', peer: shortPeerId(peerId) })
    }
    connection.handlePeerJoin(peerId)
  })
  room.onPeerLeave(({ peerId }) => {
    record({ kind: 'peer-leave', peer: shortPeerId(peerId) })
    connection.handlePeerLeave(peerId)
  })

  const shared: LiveSession = {
    sendAnnounce: actions.sendAnnounce,
    onAnnounce: actions.onAnnounce,
    onPeerJoin: connection.onPeerJoin,
    onPeerLeave: connection.onPeerLeave,
    onConnectionStateChange: connection.onStateChange,
    getConnectionState: connection.getState,
    // Leaving can't fail in a way anyone could act on.
    leave: () => void room.leave().catch(() => {}),
  }
  return { actions, connection, shared }
}

/** A snapshot request that reaches a facilitator before it has a snapshot to
 *  give, refused so its sender fails at once instead of waiting out the timeout. */
function noSnapshotYet(): never {
  throw new Error('This peer has no snapshot to give yet')
}

/** The facilitator's session. It takes every valid estimate and acknowledges
 *  it, even while nothing subscribes (as between a teardown and leaving the
 *  room), and answers snapshot requests once a responder is set. It installs no
 *  `syncState` listener, so a snapshot another peer sends it goes nowhere. */
export function joinAsFacilitator(
  sessionId: string,
  options: JoinSessionOptions = {},
): FacilitatorSession {
  const { actions, shared } = openRoom(sessionId, options)
  const estimateListeners = new Set<Parameters<FacilitatorSession['onEstimate']>[0]>()
  let responder: (() => SessionSnapshot) | null = null

  actions.takeEstimates(({ itemId, estimate, peerId, round }) => {
    for (const listener of estimateListeners) listener(itemId, estimate, peerId, round)
  })
  actions.answerSnapshotRequests(() => (responder ?? noSnapshotYet)())

  return {
    ...shared,
    sendSnapshot: actions.sendSyncState,
    onEstimate: (cb) => {
      estimateListeners.add(cb)
      return () => estimateListeners.delete(cb)
    },
    onSnapshotRequest: (cb) => {
      responder = cb
      return () => {
        if (responder === cb) responder = null
      }
    },
  }
}

/** A request error Trystero would give for a link that's gone, so the shared
 *  retry policy treats "no facilitator yet" like a dead link (ADR-003,
 *  "Acknowledged submissions"). */
function noFacilitator(): Error {
  return Object.assign(new Error("The facilitator's peer isn't known yet"), {
    kind: 'disconnected',
  })
}

/** A participant's session. It takes the facilitator's peer from the announce
 *  that carries the facilitator's participant id, hands on only that peer's
 *  snapshots, and sends estimates and snapshot requests only to it. Never a
 *  broadcast: an estimate on every peer's wire is what targeting prevents
 *  (ADR-003, "Single owner"). The first peer to announce the facilitator's id
 *  stays the facilitator while it is connected; a later claimant takes over
 *  only once every earlier one has left, as a facilitator that reloads does.
 *  The announce is still the only evidence, so a claimant that comes first
 *  wins, as the trust boundary in the peer-transport concept says. */
export function joinAsParticipant(
  sessionId: string,
  options: JoinSessionOptions = {},
): ParticipantSession {
  const { actions, connection, shared } = openRoom(sessionId, options)
  // A participant holds no round: it takes no estimates and has no snapshot to give.
  actions.refuseEstimates()
  actions.refuseSnapshotRequests()
  let facilitatorPeerId: string | null = null
  // Every connected peer that announced the facilitator's id, first one first.
  const claimants: string[] = []
  const changeListeners = new Set<(present: boolean) => void>()
  const setFacilitator = (peerId: string | null) => {
    if (peerId === facilitatorPeerId) return
    facilitatorPeerId = peerId
    for (const listener of changeListeners) listener(peerId !== null)
  }

  actions.onAnnounce((announce, peerId) => {
    if (announce.participantId !== FACILITATOR_PARTICIPANT_ID) return
    if (!claimants.includes(peerId)) claimants.push(peerId)
    setFacilitator(claimants[0] ?? null)
  })
  // Registered before anyone else can subscribe, so by the time any later
  // peer-leave subscriber runs, the facilitator is already gone.
  connection.onPeerLeave((peerId) => {
    const index = claimants.indexOf(peerId)
    if (index === -1) return
    claimants.splice(index, 1)
    setFacilitator(claimants[0] ?? null)
  })

  return {
    ...shared,
    hasFacilitator: () => facilitatorPeerId !== null,
    onFacilitatorChange: (cb) => {
      changeListeners.add(cb)
      return () => changeListeners.delete(cb)
    },
    sendEstimate: (itemId, estimate, round) =>
      facilitatorPeerId === null
        ? Promise.reject(noFacilitator())
        : actions.sendEstimate(itemId, estimate, round, facilitatorPeerId),
    requestSnapshot: () =>
      facilitatorPeerId === null
        ? Promise.reject(noFacilitator())
        : actions.requestSnapshot(facilitatorPeerId),
    onFacilitatorSnapshot: (cb) =>
      actions.onSyncState((snapshot, peerId) => {
        // A snapshot from anyone else, or from before the facilitator
        // announced itself, is dropped: the participant pulls one as soon as it
        // knows the facilitator.
        if (peerId === facilitatorPeerId) cb(snapshot)
      }),
  }
}

/** The `JoinSession` port, recording into `diagnostics`: what the composition
 *  root provides to the live session. Every join shares one recording class, so
 *  a tab numbers its WebRTC attempts across reconnects. */
export function createJoinSession(deps: { diagnostics: DiagnosticsLog }): JoinSession {
  const { diagnostics } = deps
  const rtcPolyfill = createRecordingPeerConnection((event) => diagnostics.record(event))
  return {
    asFacilitator: (sessionId) =>
      joinAsFacilitator(sessionId, { diagnostics, rtcPolyfill }),
    asParticipant: (sessionId) =>
      joinAsParticipant(sessionId, { diagnostics, rtcPolyfill }),
  }
}
