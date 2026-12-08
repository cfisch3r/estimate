import type { SessionCode } from './sessionCode'
import type { SessionMode, SessionRole } from './types'

/** The state a screen's access depends on: the connection, and whether a mode
 *  has started on the session (`useSessionStore`'s `started`). */
export type ScreenAccessState = {
  mode: SessionMode
  role: SessionRole
  sessionId: SessionCode | null
  hasEverConnected: boolean
  started: boolean
}

/** A screen that checks, on mount, whether the visitor belongs there. */
export type GuardedScreen = 'modeSelect' | 'join' | 'workspace' | 'estimate'

/**
 * Where a visitor of `screen` belongs instead, or `'allow'`: the one access
 * rule, so the guarded screens can't disagree about where a state belongs.
 *
 * - **workspace** — a live participant belongs on the estimate screen.
 * - **estimate** — only a participant who has joined: without a session back
 *   to mode selection, a facilitator to its Workspace.
 * - **modeSelect / join** (the entry screens, reached around the app's own
 *   leave only by the browser's Back button) — a joined participant goes back
 *   to the estimate screen, or to Join while still getting in; a started
 *   session to its Workspace. So Back never skips the leave confirmation or
 *   offers a load over a running session.
 */
export function screenAccessFor(
  state: ScreenAccessState,
  screen: GuardedScreen,
): 'allow' | 'workspace' | 'estimate' | 'modeSelect' | 'join' {
  const { mode, role, sessionId, hasEverConnected, started } = state
  const joined = role === 'participant' && sessionId !== null

  switch (screen) {
    case 'workspace':
      return mode === 'live' && role === 'participant' ? 'estimate' : 'allow'
    case 'estimate':
      if (sessionId === null) return 'modeSelect'
      return role === 'facilitator' ? 'workspace' : 'allow'
    case 'modeSelect':
    case 'join':
      if (joined) {
        if (hasEverConnected) return 'estimate'
        return screen === 'join' ? 'allow' : 'join'
      }
      return started ? 'workspace' : 'allow'
  }
}
