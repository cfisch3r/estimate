import { calendarDayOf, type CalendarDay } from './calendarDay'
import type { Result } from './result'

declare const IsoTimestampBrand: unique symbol

/** A moment as UTC ISO 8601 text (`2026-11-20T10:00:00.000Z`), so comparing
 *  two as text orders them in time. Only producible via isoTimestampOf() or
 *  createIsoTimestamp(); the brand is compile-time only. */
export type IsoTimestamp = string & { readonly [IsoTimestampBrand]: true }

export function isoTimestampOf(date: Date): IsoTimestamp {
  return date.toISOString() as IsoTimestamp
}

/** `text` as a timestamp if it is exactly what isoTimestampOf() writes for
 *  some moment, or 'malformed': another format would sort wrongly as text, and
 *  a day that doesn't exist would roll over into the next month. */
export function createIsoTimestamp(text: string): Result<IsoTimestamp, 'malformed'> {
  const date = new Date(text)
  if (Number.isNaN(date.getTime()) || date.toISOString() !== text) {
    return { ok: false, error: 'malformed' }
  }
  return { ok: true, value: text as IsoTimestamp }
}

declare const LocalDateTimeBrand: unique symbol

/** A calendar day with the time of day in the user's own time zone, to the
 *  minute. Only producible via localDateTimeOf(); the brand is compile-time
 *  only. */
export type LocalDateTime = CalendarDay & {
  readonly hour: number
  readonly minute: number
} & { readonly [LocalDateTimeBrand]: true }

export function localDateTimeOf(date: Date): LocalDateTime {
  return {
    ...calendarDayOf(date),
    hour: date.getHours(),
    minute: date.getMinutes(),
  } as LocalDateTime
}
