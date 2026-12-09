import { useCallback } from 'react'
import { today } from './today'
import { useSessionStore } from '../stores'

/** Start a single-user (manual-entry) session. Navigation is the caller's. */
export function useStartSingleUserSession(): () => void {
  const startSession = useSessionStore((s) => s.startSession)
  return useCallback(() => startSession(today()), [startSession])
}
