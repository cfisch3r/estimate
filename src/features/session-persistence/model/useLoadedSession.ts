import { useSessionStore } from '../../../application'
import type { LoadedSession } from '../../../domain/sessionLifecycle'

/** The session a file loaded, waiting on mode selection for a mode; null while
 *  none is. */
export function useLoadedSession(): LoadedSession | null {
  return useSessionStore((s) => (s.lifecycle.status === 'loaded' ? s.lifecycle : null))
}
