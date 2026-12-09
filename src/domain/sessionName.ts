import type { CalendarDay } from './calendarDay'
import type { Result } from './result'

declare const SessionNameBrand: unique symbol

/** What a session is called on the Workspace, the participants' screen and the
 *  saved file. Only producible via createSessionName() or datedSessionName();
 *  the brand is compile-time only, so it stays a plain string on the wire and
 *  in session files. */
export type SessionName = string & { readonly [SessionNameBrand]: true }

/** The same cap as a display name: the name travels to every participant. */
export const MAX_SESSION_NAME_LENGTH = 80

/** Trims `raw` and cuts it to the maximum length; refuses a name that is blank.
 *  Cuts whole code points, so an emoji is never split in half. */
export function createSessionName(raw: string): Result<SessionName, 'blank'> {
  const name = Array.from(raw.trim()).slice(0, MAX_SESSION_NAME_LENGTH).join('')
  if (name.length === 0) return { ok: false, error: 'blank' }
  return { ok: true, value: name as SessionName }
}

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const

/** "Session 9 Dec 2026": a new session's name, in English whatever the
 *  browser's language. */
export function datedSessionName({ year, month, day }: CalendarDay): SessionName {
  return `Session ${day} ${MONTHS[month - 1]} ${year}` as SessionName
}

/** `raw` as a name, or the name of `day` when `raw` is blank: for a name from
 *  an older file or facilitator, from before a session always had one. */
export function sessionNameOr(raw: string, day: CalendarDay): SessionName {
  const name = createSessionName(raw)
  return name.ok ? name.value : datedSessionName(day)
}
