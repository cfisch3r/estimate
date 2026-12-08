import { describe, expect, it } from 'vitest'
import { buildSessionCode, parseSessionCode } from './sessionCode'

describe('parseSessionCode', () => {
  it('trims the code and upper-cases it', () => {
    expect(parseSessionCode(' k7f9q2 ')).toEqual({ ok: true, value: 'K7F9Q2' })
  })

  it('refuses a code that is empty after trimming', () => {
    expect(parseSessionCode('   ')).toEqual({ ok: false, error: 'empty' })
  })
})

describe('buildSessionCode', () => {
  const bytes = (...values: number[]) => {
    const queue = [...values]
    return () => {
      const next = queue.shift()
      if (next === undefined) throw new Error('ran out of bytes')
      return next
    }
  }

  it('maps each byte to a character of the unambiguous alphabet', () => {
    expect(buildSessionCode(bytes(0, 1, 7, 8, 28, 29))).toBe('239AYZ')
  })

  it('wraps bytes past the alphabet around it', () => {
    expect(buildSessionCode(bytes(30, 31, 60, 61, 239, 0))).toBe('2323Z2')
  })

  it('skips bytes that would make some characters likelier than others', () => {
    expect(buildSessionCode(bytes(240, 255, 0, 0, 0, 0, 0, 0))).toBe('222222')
  })

  it('builds a code its own parser accepts unchanged', () => {
    const code = buildSessionCode(bytes(3, 14, 15, 9, 26, 5))
    expect(parseSessionCode(code)).toEqual({ ok: true, value: code })
  })
})
