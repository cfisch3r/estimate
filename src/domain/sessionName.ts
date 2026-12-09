import type { CalendarDay } from './calendarDay'
import type { Result } from './result'

declare const SessionNameBrand: unique symbol

export type SessionName = string & { readonly [SessionNameBrand]: true }

export function createSessionName(_raw: string): Result<SessionName, 'blank'> {
  throw new Error('not implemented yet')
}

export function datedSessionName(_day: CalendarDay): SessionName {
  throw new Error('not implemented yet')
}
