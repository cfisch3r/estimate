import type { DisplayName } from '../../domain/displayName'
import type { SessionCode } from '../../domain/sessionCode'
import { useConnectionStore, useRoundStore } from '../stores'
import { useLiveSession } from './useLiveSession'
import { useParticipantIdentity } from '../ports/participantIdentityContext'

/** Join a live session as a participant: fetch this client's id from the
 *  identity port, record the join, clear any stale round view left over from a
 *  previous session, and open the peer connection. The round is cleared here
 *  rather than in the connection store so the stores stay independent of each
 *  other (see ADR-005). */
export function useJoinLiveSession(): (
  sessionCode: SessionCode,
  name: DisplayName,
) => void {
  const joinLiveSession = useConnectionStore((s) => s.joinLiveSession)
  const clearRound = useRoundStore((s) => s.clearRound)
  const { participant } = useLiveSession()
  const { getOrCreateParticipantId } = useParticipantIdentity()

  return (sessionCode, name) => {
    joinLiveSession(sessionCode, name, getOrCreateParticipantId())
    clearRound()
    participant.open(sessionCode)
  }
}
