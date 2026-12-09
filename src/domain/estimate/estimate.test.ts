import { describe, expect, it } from 'vitest'
import { participantIdOf } from '../testFixtures'
import { createEstimate, estimateErrorText } from './estimate'

describe('createEstimate', () => {
  const participantId = participantIdOf('p-1')

  it('accepts ordered values for a participant', () => {
    expect(createEstimate({ participantId, best: 2, likely: 5, worst: 8 })).toEqual({
      ok: true,
      value: { participantId, best: 2, likely: 5, worst: 8 },
    })
  })

  it('refuses values out of order', () => {
    const result = createEstimate({ participantId, best: 5, likely: 2, worst: 8 })

    expect(result).toEqual({
      ok: false,
      error: { code: 'best-above-likely', fields: ['best', 'likely'] },
    })
    if (!result.ok) expect(estimateErrorText(result.error)).toBe('best must be ≤ likely')
  })
})
