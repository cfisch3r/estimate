import { describe, expect, it } from 'vitest'
import { createIsoTimestamp, isoTimestampOf, localDateTimeOf } from './timestamps'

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

describe('createIsoTimestamp', () => {
  it('accepts what isoTimestampOf writes', () => {
    expect(createIsoTimestamp('2026-11-20T10:00:00.000Z')).toEqual({
      ok: true,
      value: '2026-11-20T10:00:00.000Z',
    })
  })

  it.each([
    ['another format, which would sort wrongly', '2026-11-20 10:00'],
    ['a day that would roll over', '2026-02-30T10:00:00.000Z'],
    ['no time at all', 'yesterday'],
  ])('refuses %s', (_, text) => {
    expect(createIsoTimestamp(text)).toEqual({ ok: false, error: 'malformed' })
  })
})
