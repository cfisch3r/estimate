import { calendarDayOf, type CalendarDay } from '../../domain/calendarDay'

export function today(): CalendarDay {
  return calendarDayOf(new Date())
}
