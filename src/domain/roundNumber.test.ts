import { describe, expect, it } from 'vitest'
import { createRoundNumber, FIRST_ROUND, nextRoundNumber } from './roundNumber'

describe('createRoundNumber', () => {
  it.each([0, 3])('keeps the whole number %d', (raw) => {
    expect(createRoundNumber(raw)).toEqual({ ok: true, value: raw })
  })

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 1e300])('refuses %d', (raw) => {
    expect(createRoundNumber(raw)).toEqual({
      ok: false,
      error: 'not-non-negative-integer',
    })
  })
})

describe('round numbers', () => {
  it('starts at 0', () => {
    expect(FIRST_ROUND).toBe(0)
  })

  it('counts up by one', () => {
    expect(nextRoundNumber(nextRoundNumber(FIRST_ROUND))).toBe(2)
  })
})
