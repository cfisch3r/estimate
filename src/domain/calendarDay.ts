import type { Result } from './result'

declare const CalendarDayBrand: unique symbol

/** A date of the calendar in the user's own time zone. Only producible via
 *  createCalendarDay() or calendarDayOf(), so its month and day always exist;
 *  the brand is compile-time only. */
export type CalendarDay = {
  readonly year: number
  readonly month: number
  readonly day: number
} & {
  readonly [CalendarDayBrand]: true
}

/** The day `day` of month `month` (1 to 12) of `year`, or 'no-such-day' when
 *  that day doesn't exist, such as 30 February. */
export function createCalendarDay(
  year: number,
  month: number,
  day: number,
): Result<CalendarDay, 'no-such-day'> {
  const date = new Date(year, month - 1, day)
  const exists =
    date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
  if (!exists) return { ok: false, error: 'no-such-day' }
  return { ok: true, value: { year, month, day } as CalendarDay }
}

/** The local calendar day `date` falls on. */
export function calendarDayOf(date: Date): CalendarDay {
  return {
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
  } as CalendarDay
}
