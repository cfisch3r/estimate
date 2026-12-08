import { describe, expect, it } from 'vitest'
import { parseSessionCode } from './sessionCode'

describe('parseSessionCode', () => {
  it('trims the code and upper-cases it', () => {
    expect(parseSessionCode(' k7f9q2 ')).toEqual({ ok: true, value: 'K7F9Q2' })
  })

  it('refuses a code that is empty after trimming', () => {
    expect(parseSessionCode('   ')).toEqual({ ok: false, error: 'empty' })
  })
})
