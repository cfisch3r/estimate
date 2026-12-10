import {
  useConnectionStore,
  useFacilitatorRoundStore,
  useParticipantRoundStore,
  useSessionStore,
} from '../stores'
import { useLiveSession } from './useLiveSession'

/** End this client's session, in either mode: drop the P2P connection, if
 *  any, and reset all three stores back to a new session: the connection store, the participant-side round view, and the
 *  session itself (a participant's name and unit come from the facilitator's
 *  snapshot and must not leak into the next session). Composed here rather
 *  than inside any one store because `round.ts` reads the connection store's
 *  `role`, so the stores must not call each other (see ADR-005). */
export function useEndSession(): () => void {
  const leaveLiveSession = useConnectionStore((s) => s.leaveLiveSession)
  const clearFacilitatorRounds = useFacilitatorRoundStore((s) => s.clear)
  const clearParticipantRound = useParticipantRoundStore((s) => s.clear)
  const resetSession = useSessionStore((s) => s.resetSession)
  const { link } = useLiveSession()

  return () => {
    link.leave()
    leaveLiveSession()
    clearFacilitatorRounds()
    clearParticipantRound()
    resetSession()
  }
}
