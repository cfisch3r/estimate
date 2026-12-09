import { describe, expect, it } from 'vitest'
import { createSessionName, datedSessionName, sessionNameOr } from './sessionName'

describe('createSessionName', () => {
  it('trims the name', () => {
    expect(createSessionName('  Sprint 42  ')).toEqual({ ok: true, value: 'Sprint 42' })
  })

  it.each(['', '   '])('refuses the blank name %j', (raw) => {
    expect(createSessionName(raw)).toEqual({ ok: false, error: 'blank' })
  })

  it('cuts a long name at 80 code points without splitting an emoji', () => {
    const name = createSessionName('x'.repeat(79) + '🙂🙂')
    expect(name.ok && Array.from(name.value)).toHaveLength(80)
    expect(name.ok && name.value.endsWith('🙂')).toBe(true)
  })
})

describe('datedSessionName', () => {
  it.each([
    [{ year: 2026, month: 12, day: 9 }, 'Session 9 Dec 2026'],
    [{ year: 2027, month: 1, day: 1 }, 'Session 1 Jan 2027'],
  ])('names %o %j', (day, name) => {
    expect(datedSessionName(day)).toBe(name)
  })
})

describe('sessionNameOr', () => {
  const day = { year: 2026, month: 12, day: 10 }

  it('keeps a name that is not blank', () => {
    expect(sessionNameOr(' Sprint 42 ', day)).toBe('Sprint 42')
  })

  it('names a blank name after the day', () => {
    expect(sessionNameOr('  ', day)).toBe('Session 10 Dec 2026')
  })
})
