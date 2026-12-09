import type { LiveConnectionStatus, SessionRole } from '../types'
import type { IceConnectionState, PeerConnectionState } from './connectionStates'
import type { SessionCode } from '../sessionCode'
import type { AttemptNumber } from './attemptNumber'
import type { ShortPeerId } from './peerIds'
import type { TabId } from './tabId'
import type { IsoTimestamp } from '../timestamps'

// What the connection diagnosis records. Plain data, so an entry
// survives `localStorage` and `page.evaluate` unchanged. No entry ever holds an
// address, a name, an estimate value, an item title or a note.

/** An ICE candidate's type, as the `typ` token of its candidate line names it. */
export type CandidateType = 'host' | 'srflx' | 'prflx' | 'relay'

export type CandidateProtocol = 'udp' | 'tcp'

/** Whose session description a candidate came from. */
export const CANDIDATE_SIDES = ['local', 'remote'] as const

export type CandidateSide = (typeof CANDIDATE_SIDES)[number]

/** All the diagnosis keeps of a candidate: never its address or port. */
export interface CandidateKind {
  type: CandidateType
  protocol: CandidateProtocol
}

/** One fact about a live session, as recorded. */
export type DiagnosticEvent =
  | { kind: 'session-start'; sessionCode: SessionCode; role: SessionRole }
  | { kind: 'status'; status: LiveConnectionStatus }
  | { kind: 'peer-join' | 'peer-leave'; peer: ShortPeerId }
  /** A join failure: a room error that marks the session disconnected, with
   *  the library's text for it. */
  | { kind: 'join-error'; error: string; peer?: ShortPeerId }
  /** Any other room error, by its code only: the library may build its text
   *  from an underlying error, such as a relay's address. */
  | { kind: 'room-error'; code: string; peer?: ShortPeerId }
  | {
      kind: 'rtc-candidates'
      attempt: AttemptNumber
      side: CandidateSide
      candidates: CandidateKind[]
    }
  | {
      kind: 'rtc-state'
      attempt: AttemptNumber
      connectionState: PeerConnectionState
      iceConnectionState: IceConnectionState
    }
  | {
      kind: 'rtc-selected'
      attempt: AttemptNumber
      local: CandidateKind
      remote: CandidateKind
    }

/** A recorded event with when and where it happened. */
export type DiagnosticEntry = DiagnosticEvent & {
  at: IsoTimestamp
  tab: TabId
}
