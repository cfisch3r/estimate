import type { SessionCode } from '../../domain/sessionCode'
import { participantAnnounceFor } from '../../domain/connection'
import type { DiagnosticEvent } from '../../domain/diagnosis/types'
import type {
  ConnectionStatus,
  LiveConnectionStatus,
  SessionRole,
} from '../../domain/types'
import type { DiagnosticsLog } from '../ports/outbound/diagnosticsLog'
import type {
  ConnectionState,
  JoinSession,
  LiveSession,
} from '../ports/outbound/networkTransport'
import { useConnectionStore } from '../stores/connection'

type Unsubscribe = () => void

/** What an attached role may ask of the link while its session is open. */
export interface OpenLink {
  /** Re-derive the status the user sees from the link's current state. */
  syncStatus(): void
  /** Whether this session is still the open one: false once replaced or left. */
  isCurrent(): boolean
}

/** How a role opens through the live link. Everything role-specific comes in
 *  here, so the link itself never asks which role it is. */
export interface RoleOpening<S extends LiveSession> {
  /** Recorded in the connection diagnosis only. */
  role: SessionRole
  join(joinSession: JoinSession, code: SessionCode): S
  /** The status the user sees for the link's current state. */
  statusOf(state: ConnectionState, session: S): ConnectionStatus
  /** Subscribes the role's own handlers; called once per open, with fresh state. */
  attach(session: S, link: OpenLink): Unsubscribe[]
}

/** The one open live session, and what both roles do the same way with it. */
export interface LiveLink {
  /** Leave whatever was open and open `code` the way `opening` says. */
  open<S extends LiveSession>(code: SessionCode, opening: RoleOpening<S>): void
  /** Open `code` again in the role the last session was opened in. Does
   *  nothing before an open or after `leave`. */
  reopen(code: SessionCode): void
  /** Leave the room and reset the connection status. */
  leave(): void
  /** Leave the room without touching the stores. */
  dispose(): void
}

/** Owns the single live peer session for the app: opening one leaves the
 *  previous, whichever role opens it. For both roles it announces this client
 *  on open and on every peer join, stores the names others announce, writes the
 *  status the user sees and the peer count, and records the session start and
 *  each status change in the connection diagnosis. Framework-free: the
 *  transport is passed in. */
export function createLiveLink(deps: {
  joinSession: JoinSession
  diagnostics: DiagnosticsLog
}): LiveLink {
  let current: { session: LiveSession; unsubscribe: Unsubscribe } | null = null
  let reopenAs: ((code: SessionCode) => void) | null = null

  // The port promises never to throw.
  const record = (event: DiagnosticEvent) => deps.diagnostics.record(event)

  // The status line the diagnosis shows is the one the user saw, so it records
  // the derived status, and only when that changes. Null until a live session
  // started, so ending a session that never went live records nothing.
  let lastRecordedStatus: LiveConnectionStatus | null = null
  const recordStatus = (status: LiveConnectionStatus) => {
    if (status === lastRecordedStatus) return
    lastRecordedStatus = status
    record({ kind: 'status', status })
  }

  function close() {
    current?.unsubscribe()
    current?.session.leave()
    current = null
  }

  // Trystero doesn't replay history to a newcomer, so every client (re-)broadcasts
  // its own `participantId -> display name` on open and again whenever a peer
  // joins, letting reveal rows show real names instead of "Teammate N".
  function announceSelf(session: LiveSession) {
    const announcement = participantAnnounceFor(useConnectionStore.getState())
    if (announcement) session.sendAnnounce(announcement)
  }

  function open<S extends LiveSession>(code: SessionCode, opening: RoleOpening<S>) {
    close()
    lastRecordedStatus = null
    const session = opening.join(deps.joinSession, code)
    const entry = { session, unsubscribe: () => {} }
    current = entry
    reopenAs = (again) => open(again, opening)

    const syncStatus = (state: ConnectionState) => {
      const status = opening.statusOf(state, session)
      const { setConnectionStatus, setPeerCount } = useConnectionStore.getState()
      setConnectionStatus(status)
      setPeerCount(state.peerIds.length)
      recordStatus(status)
    }
    const link: OpenLink = {
      syncStatus: () => syncStatus(session.getConnectionState()),
      isCurrent: () => current === entry,
    }

    const unsubscribers = [
      session.onConnectionStateChange(syncStatus),
      session.onAnnounce((announce) =>
        useConnectionStore
          .getState()
          .applyParticipantName(announce.participantId, announce.name),
      ),
      session.onPeerJoin(() => announceSelf(session)),
      ...opening.attach(session, link),
    ]
    entry.unsubscribe = () => unsubscribers.forEach((off) => off())

    record({ kind: 'session-start', sessionCode: code, role: opening.role })
    link.syncStatus()
    announceSelf(session)
  }

  return {
    open,
    reopen: (code) => reopenAs?.(code),
    leave: () => {
      close()
      reopenAs = null
      const { setConnectionStatus, setPeerCount } = useConnectionStore.getState()
      setConnectionStatus('idle')
      setPeerCount(0)
      if (lastRecordedStatus !== null) recordStatus('idle')
    },
    dispose: close,
  }
}
