import {
  useConnectionPhase,
  type ConnectionPhase,
} from '../../../shared/lib/useConnectionPhase'
import { useConnectionStore, useRoundStore, useSessionStore } from '../../../application'
import { ownParticipantId } from '../../../domain/connection'
import { livePhaseOf } from '../../../domain/item'
import type { SessionCode } from '../../../domain/sessionCode'
import type { LiveRound } from '../../../domain/types'

/** "{sessionName} ({sessionCode})" once the facilitator's session name has
 *  reached this client (see the sync protocol's `sessionName` field) — falls
 *  back to the join code alone while it hasn't, e.g. an older facilitator, or
 *  the brief window before the first snapshot lands. */
function formatSessionKicker(
  sessionName: string,
  sessionCode: SessionCode | null,
): string {
  const trimmed = sessionName.trim()
  return trimmed ? `${trimmed} (${sessionCode})` : `Session ${sessionCode}`
}

/** The participant screen's read-model: which panel to show, plus the store
 *  values the panels share. Keeps the store fan-out out of the page component. */
export function useParticipantRound() {
  const sessionCode = useConnectionStore((s) => s.sessionCode)
  const sessionName = useSessionStore((s) => s.sessionName)
  const myName = useConnectionStore((s) => s.myName)
  const connectionStatus = useConnectionStore((s) => s.connectionStatus)
  const hasEverConnected = useConnectionStore((s) => s.hasEverConnected)
  const unit = useSessionStore((s) => s.unit)
  const peerCount = useConnectionStore((s) => s.peerCount)
  const participantId = useConnectionStore(ownParticipantId)
  const participantNames = useConnectionStore((s) => s.participantNames)
  const liveRound = useRoundStore((s) => s.liveRound)
  // Down = we reached the session at some point and now hold no peers. Derived
  // from the store rather than the tracker's status because every (re)open builds a
  // fresh tracker: keying off status alone would clear the alarm the instant
  // Reconnect is pressed, hiding a rejoin that never succeeds.
  const connectionPhase: ConnectionPhase = useConnectionPhase(
    hasEverConnected && peerCount === 0,
  )

  const shared = {
    unit,
    kicker: formatSessionKicker(sessionName, sessionCode),
    connectionStatus,
    connectionPhase,
    participantId,
    participantNames,
  }

  // A discriminated union, so a caller that switches on `view` gets a non-null
  // `liveRound` in every round state without re-checking.
  if (!liveRound) {
    // No name means no joined session; the session guard sends the visitor away.
    if (myName === null) return { ...shared, view: 'noSession' as const, liveRound: null }
    return { ...shared, view: 'lobby' as const, liveRound: null, myName }
  }
  const live = livePhaseOf(liveRound)
  if (live.phase === 'revealed') {
    return {
      ...shared,
      view: 'revealed' as const,
      liveRound: liveRound satisfies LiveRound,
    }
  }
  // A submission would be dropped, so there is no form to offer.
  if (live.phase === 'finalizedEarlier') {
    return {
      ...shared,
      view: 'finalized' as const,
      liveRound,
      finalResult: live.finalResult,
    }
  }
  if (liveRound.mySubmission) {
    return {
      ...shared,
      view: 'waiting' as const,
      liveRound,
      mySubmission: liveRound.mySubmission,
    }
  }
  return { ...shared, view: 'estimating' as const, liveRound }
}

export type RoundView = ReturnType<typeof useParticipantRound>['view']
