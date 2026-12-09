import type { DisplayName } from '../../domain/displayName'
import type { SessionCode } from '../../domain/sessionCode'
import {
  useConnectionStore,
  useFacilitatorRoundStore,
  useParticipantRoundStore,
} from '../stores'
import { useLiveSession } from './useLiveSession'
import { useParticipantIdentity } from '../ports/participantIdentityContext'

/** The round is cleared here rather than in the connection store so the stores
 *  stay independent of each other (ADR-005). */
export function useJoinLiveSession(): (
  sessionCode: SessionCode,
  name: DisplayName,
) => void {
  const joinLiveSession = useConnectionStore((s) => s.joinLiveSession)
  const clearFacilitatorRounds = useFacilitatorRoundStore((s) => s.clear)
  const clearParticipantRound = useParticipantRoundStore((s) => s.clear)
  const { participant } = useLiveSession()
  const { getOrCreateParticipantId } = useParticipantIdentity()

  return (sessionCode, name) => {
    joinLiveSession(sessionCode, name, getOrCreateParticipantId())
    clearFacilitatorRounds()
    clearParticipantRound()
    participant.open(sessionCode)
  }
}
