import { expect, it } from 'vitest'
import { calendarDayOf } from './calendarDay'

it('takes the local day, counting months from 1', () => {
  expect(calendarDayOf(new Date(2026, 11, 9, 23, 30))).toEqual({
    year: 2026,
    month: 12,
    day: 9,
  })
})
