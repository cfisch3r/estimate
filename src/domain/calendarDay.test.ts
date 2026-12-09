import { describe, expect, it } from 'vitest'
import { calendarDayOf, createCalendarDay } from './calendarDay'

describe('calendarDayOf', () => {
  it('takes the local day, counting months from 1', () => {
    expect(calendarDayOf(new Date(2026, 11, 9, 23, 30))).toEqual({
      year: 2026,
      month: 12,
      day: 9,
    })
  })
})

describe('createCalendarDay', () => {
  it('builds a day that exists', () => {
    expect(createCalendarDay(2028, 2, 29)).toEqual({
      ok: true,
      value: { year: 2028, month: 2, day: 29 },
    })
  })

  it.each([
    [2026, 0, 9],
    [2026, 13, 9],
    [2026, 2, 30],
    [2026, 12, 0],
    [2026, 12, 9.5],
  ])('refuses %i-%i-%s, which no calendar has', (year, month, day) => {
    expect(createCalendarDay(year, month, day)).toEqual({
      ok: false,
      error: 'no-such-day',
    })
  })
})
