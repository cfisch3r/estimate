import type { DisplayName } from '../../domain/displayName'
import { useConnectionStore, useRoundStore } from '../stores'
import { useLiveSession } from './useLiveSession'
import { useParticipantIdentity } from '../ports/participantIdentityContext'

/** Join a live session as a participant: fetch this client's id from the identity port, record the join in
 *  `connection.ts` (which accepts and normalises the code), clear any stale round view left over from a previous session,
 *  and open the peer connection. The round is cleared here rather than in
 *  `connection.ts` itself so the stores stay independent of each other (see
 *  ADR-005). */
export function useJoinLiveSession(): (sessionCode: string, name: DisplayName) => void {
  const joinLiveSession = useConnectionStore((s) => s.joinLiveSession)
  const clearRound = useRoundStore((s) => s.clearRound)
  const { participant } = useLiveSession()
  const { getOrCreateParticipantId } = useParticipantIdentity()

  return (sessionCode, name) => {
    const code = joinLiveSession(sessionCode, name, getOrCreateParticipantId())
    if (code !== null) {
      clearRound()
      participant.open(code)
    }
  }
}
