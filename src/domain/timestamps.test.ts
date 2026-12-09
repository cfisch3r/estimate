import { describe, expect, it } from 'vitest'
import { isoTimestampOf, localDateTimeOf } from './timestamps'

describe('isoTimestampOf', () => {
  it('writes the moment as UTC ISO 8601', () => {
    expect(isoTimestampOf(new Date(Date.UTC(2026, 10, 20, 10, 0, 5)))).toBe(
      '2026-11-20T10:00:05.000Z',
    )
  })

  it('orders as text the way the moments order in time', () => {
    const earlier = isoTimestampOf(new Date(Date.UTC(2026, 10, 20, 9, 59, 59)))
    const later = isoTimestampOf(new Date(Date.UTC(2026, 10, 20, 10, 0, 0)))

    expect(earlier.localeCompare(later)).toBeLessThan(0)
  })
})

describe('localDateTimeOf', () => {
  it('takes the local date and time to the minute, with months from 1', () => {
    expect(localDateTimeOf(new Date(2026, 2, 7, 9, 5, 42))).toEqual({
      year: 2026,
      month: 3,
      day: 7,
      hour: 9,
      minute: 5,
    })
  })
})
