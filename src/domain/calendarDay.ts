/** A calendar date in the user's own time zone; `month` counts from 1. */
export type CalendarDay = { year: number; month: number; day: number }

/** The local calendar day `date` falls on. */
export function calendarDayOf(date: Date): CalendarDay {
  return { year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate() }
}
