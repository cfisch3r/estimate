import type { CalendarDay } from './calendarDay'
import {
  hasUnsavedChanges,
  savedSessionOf,
  type SavedSession,
  type SessionContent,
} from './savedSession'
import { datedSessionName, type SessionName } from './sessionName'

/** A session's unit and items: what it holds whatever its lifecycle. */
export type SessionHoldings = Pick<SessionContent, 'unit' | 'items'>

export type NewSession = { status: 'new' }
/** A saved session read from a file, waiting on mode selection for a mode. */
export type LoadedSession = {
  status: 'loaded'
  sessionName: SessionName
  savedBaseline: SavedSession
  fileName: string
}
/** A session a mode has started on this browser, until it is left.
 *  `savedBaseline` is what "unsaved changes" compares against. */
export type StartedSession = {
  status: 'started'
  sessionName: SessionName
  savedBaseline: SavedSession
}
/** A participant's view of the facilitator's session, once its first snapshot
 *  has arrived. */
export type JoinedSession = { status: 'joined'; sessionName: SessionName }

export type SessionLifecycle = NewSession | LoadedSession | StartedSession | JoinedSession

export const NEW_SESSION: NewSession = { status: 'new' }

export function loadedSession(saved: SavedSession, fileName: string): LoadedSession {
  return {
    status: 'loaded',
    sessionName: saved.sessionName,
    savedBaseline: saved,
    fileName,
  }
}

/** `lifecycle` once a mode starts on it on `startedOn`. A loaded session keeps
 *  its name and file; any other is named after the day, if it has no name, and
 *  compares with itself as it starts, so an untouched session has nothing to
 *  lose. Starting a started session changes nothing. */
export function startedSession(
  lifecycle: SessionLifecycle,
  holdings: SessionHoldings,
  startedOn: CalendarDay,
): StartedSession {
  switch (lifecycle.status) {
    case 'started':
      return lifecycle
    case 'loaded':
      return {
        status: 'started',
        sessionName: lifecycle.sessionName,
        savedBaseline: lifecycle.savedBaseline,
      }
    case 'joined':
    case 'new': {
      const sessionName =
        lifecycle.status === 'joined'
          ? lifecycle.sessionName
          : datedSessionName(startedOn)
      return {
        status: 'started',
        sessionName,
        savedBaseline: savedSessionOf({ sessionName, ...holdings }),
      }
    }
  }
}

/** A started session saved as `saved`: the new baseline. */
export function savedAs(saved: SavedSession): StartedSession {
  return { status: 'started', sessionName: saved.sessionName, savedBaseline: saved }
}

/** `lifecycle` renamed to `name`; only a started session is renamed on this
 *  browser, a participant takes the facilitator's name through `joinedAs`. */
export function renamed(
  lifecycle: SessionLifecycle,
  name: SessionName,
): SessionLifecycle {
  return lifecycle.status === 'started' ? { ...lifecycle, sessionName: name } : lifecycle
}

export function joinedAs(name: SessionName): JoinedSession {
  return { status: 'joined', sessionName: name }
}

/** The session's name, or null while it has none yet. */
export function sessionNameIn(lifecycle: SessionLifecycle): SessionName | null {
  return lifecycle.status === 'new' ? null : lifecycle.sessionName
}

/** Whether the session holds changes its last save or load doesn't. Only a
 *  started session can have any: before a mode starts there is nothing to
 *  change, and a participant has nothing to save. */
export function hasUnsavedChangesIn(
  lifecycle: SessionLifecycle,
  holdings: SessionHoldings,
): boolean {
  if (lifecycle.status !== 'started') return false
  return hasUnsavedChanges(
    { sessionName: lifecycle.sessionName, ...holdings },
    lifecycle.savedBaseline,
  )
}
