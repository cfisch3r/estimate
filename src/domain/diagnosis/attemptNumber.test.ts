import { describe, expect, it } from 'vitest'
import { createAttemptNumber } from './attemptNumber'

describe('createAttemptNumber', () => {
  it('keeps a whole number from 1', () => {
    expect(createAttemptNumber(3)).toEqual({ ok: true, value: 3 })
  })

  it.each([0, -1, 1.5, Number.NaN])('refuses %d', (raw) => {
    expect(createAttemptNumber(raw)).toEqual({ ok: false, error: 'not-positive-integer' })
  })
})
