import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { useConnectionStore } from '../../../application'
import { useConnectionPhase } from '../../../shared/lib/useConnectionPhase'
import { ROUTES } from '../../../shared/lib/routes'
import { useJoinLiveSession } from '../../../application'
import type { DisplayName } from '../../../domain/displayName'
import type { SessionCode } from '../../../domain/sessionCode'

/** The participant's join attempt as a small flow: `join` starts it, `connecting`
 *  / `failed` describe where it stands, and it navigates onward to the estimate
 *  screen once the facilitator link is confirmed. */
export function useJoinFlow() {
  const connectionStatus = useConnectionStore((s) => s.connectionStatus)
  const joinLiveSession = useJoinLiveSession()
  const navigate = useNavigate()
  // A join already under way when this screen mounts — the browser's Back
  // button led away and the entry-screen guard led back — is still this
  // client's own attempt, so it navigates onward once it connects.
  const [submitted, setSubmitted] = useState(() => {
    const { role, sessionCode } = useConnectionStore.getState()
    return role === 'participant' && sessionCode !== null
  })
  const [attempt, setAttempt] = useState(0)

  const connecting = connectionStatus === 'connecting'
  // When a join counts as failed: peer-transport.md, "Connection state
  // machine" and "What the participant is told".
  //
  // `attempt` forces the grace timer to restart on Retry: a rejoin tears down
  // and reconnects while connectionStatus stays 'connecting' throughout, so
  // the boolean alone would never signal a fresh attempt.
  const connectionPhase = useConnectionPhase(submitted && connecting, attempt)
  const failed = connectionStatus === 'disconnected' || connectionPhase === 'lost'

  // Only this client's own join attempt should navigate onward — not a 'connected'
  // status left in the store by some other flow.
  useEffect(() => {
    if (submitted && connectionStatus === 'connected') {
      navigate(ROUTES.estimate)
    }
  }, [submitted, connectionStatus, navigate])

  function join(sessionCode: SessionCode, name: DisplayName) {
    setSubmitted(true)
    setAttempt((a) => a + 1)
    joinLiveSession(sessionCode, name)
  }

  return { join, connecting, failed }
}
