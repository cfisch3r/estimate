import { useConnectionStore } from '../stores'
import { useLiveSession } from './useLiveSession'

/** Re-open the peer connection to the current session after it dropped or a
 *  join failed, in the role it was opened in. `canReconnect` is false when
 *  there is no session to rejoin. */
export function useReconnect(): { reconnect: () => void; canReconnect: boolean } {
  const sessionId = useConnectionStore((s) => s.sessionId)
  const { link } = useLiveSession()

  return {
    reconnect: () => {
      if (sessionId) link.reopen(sessionId)
    },
    canReconnect: Boolean(sessionId),
  }
}
