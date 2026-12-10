import { describe, expect, it, vi } from 'vitest'
import { computeCI90 } from '../../domain/estimate'
import {
  parseWireAnnounce,
  parseWireEstimate,
  parseWireFinalResult,
  parseWireRound,
  parseWireUnit,
} from './wireParse'

describe('parseWireEstimate', () => {
  it('accepts a well-formed estimate', () => {
    const result = parseWireEstimate({ participantId: 'a', best: 1, likely: 2, worst: 3 })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.value).toMatchObject({ participantId: 'a', likely: 2 })
  })

  it('rejects an order violation with the rule it breaks as a sentence', () => {
    expect(
      parseWireEstimate({ participantId: 'a', best: 3, likely: 2, worst: 1 }),
    ).toEqual({
      ok: false,
      error: 'best must be ≤ likely',
    })
  })

  it('rejects a blank participantId', () => {
    expect(
      parseWireEstimate({ participantId: ' ', best: 1, likely: 2, worst: 3 }).ok,
    ).toBe(false)
  })

  it.each([null, undefined])(
    'turns a %s payload into a failure instead of throwing',
    (v) => {
      const result = parseWireEstimate(v)
      expect(result.ok).toBe(false)
    },
  )

  it('turns a non-Error throw into a failure with the stringified reason', () => {
    const hostile = {
      get participantId(): string {
        throw 'boom'
      },
    }
    expect(parseWireEstimate(hostile)).toEqual({ ok: false, error: 'boom' })
  })
})

describe('parseWireUnit', () => {
  it('passes a known unit through', () => {
    expect(parseWireUnit('hours', 'days')).toBe('hours')
  })

  it.each(['weeks!', 3, null, undefined])('falls back for %s', (v) => {
    expect(parseWireUnit(v, 'days')).toBe('days')
  })
})

describe('parseWireFinalResult', () => {
  const valid = { min: 2, expected: 3, max: 6, ci90: computeCI90(3, 2, 6) }

  it('accepts a final result that keeps every rule', () => {
    expect(parseWireFinalResult(valid)).toEqual(valid)
  })

  it.each([
    ['missing (older facilitator build)', undefined],
    ['null (pending item)', null],
    ['not an object', 'final'],
    ['missing a field', { min: 2, expected: 3, max: 6 }],
    ['a field that is not a number', { ...valid, max: '6' }],
    ['a range that breaks a rule', { ...valid, min: 9 }],
  ])('treats a final result that is %s as none', (_label, input) => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(parseWireFinalResult(input)).toBeNull()
    warn.mockRestore()
  })

  it('says why it drops a malformed final result, but not a missing one', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    parseWireFinalResult(undefined)
    parseWireFinalResult(null)
    expect(warn).not.toHaveBeenCalled()
    parseWireFinalResult({ ...valid, min: 9 })
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith(
      'Dropping malformed final result in incoming snapshot:',
      expect.stringContaining('minimum is above the maximum'),
    )
    warn.mockRestore()
  })
})

describe('parseWireAnnounce', () => {
  it('turns a peer name into a display name', () => {
    expect(parseWireAnnounce({ participantId: 'p-2', name: '  Jordan  ' })).toEqual({
      participantId: 'p-2',
      name: 'Jordan',
    })
  })

  it.each([
    ['a non-object', null],
    ['a missing name', { participantId: 'p-1' }],
    ['a non-string name', { participantId: 'p-1', name: 42 }],
    ['a blank name', { participantId: 'p-1', name: '   ' }],
    ['a missing participant id', { name: 'Sam' }],
    ['a blank participant id', { participantId: '   ', name: 'Sam' }],
  ])('refuses %s', (_case, input) => {
    expect(parseWireAnnounce(input)).toBeNull()
  })
})

describe('parseWireRound', () => {
  it.each([0, 2])('keeps the round %d', (raw) => {
    expect(parseWireRound(raw)).toEqual({ ok: true, value: raw })
  })

  it.each([undefined, '2', -1, 1.5, Number.NaN])('refuses %s', (raw) => {
    expect(parseWireRound(raw)).toEqual({ ok: false, error: 'no whole-number round' })
  })
})
