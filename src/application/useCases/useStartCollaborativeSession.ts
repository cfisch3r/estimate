import { today } from './today'
import {
  useConnectionStore,
  useFacilitatorRoundStore,
  useParticipantRoundStore,
  useSessionStore,
} from '../stores'
import { useLiveSession } from './useLiveSession'
import { generateSessionCode } from './sessionCode'

/** Start a facilitator-hosted live session: generate its join code, start the
 *  session on its first pending item, and open the peer connection. Navigation is the caller's. */
export function useStartCollaborativeSession(): () => void {
  const startCollaborative = useConnectionStore((s) => s.startCollaborative)
  const startSession = useSessionStore((s) => s.startSession)
  const clearFacilitatorRounds = useFacilitatorRoundStore((s) => s.clear)
  const clearParticipantRound = useParticipantRoundStore((s) => s.clear)
  const { facilitator } = useLiveSession()

  return () => {
    const sessionCode = generateSessionCode()
    startSession(today())
    clearFacilitatorRounds()
    clearParticipantRound()
    startCollaborative(sessionCode)
    facilitator.open(sessionCode)
  }
}
