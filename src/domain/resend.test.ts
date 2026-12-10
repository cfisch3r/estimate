import type { RevealOverrides } from './testFixtures'
import { describe, expect, it } from 'vitest'
import { createEstimate, estimateErrorText, type Estimate } from './estimate'
import { needsResend, roundKey } from './resend'
import type { LiveRound } from './types'
import { participantIdOf, itemTitleOf, itemIdOf, roundNumberOf } from './testFixtures'
import { FIRST_ROUND } from './roundNumber'

function mine(best: number, likely: number, worst: number): Estimate {
  const result = createEstimate({
    participantId: participantIdOf('me'),
    best,
    likely,
    worst,
  })
  if (!result.ok) throw new Error(estimateErrorText(result.error))
  return result.value
}

function round(overrides: RevealOverrides<LiveRound> = {}): LiveRound {
  return {
    item: { id: itemIdOf('i'), title: itemTitleOf('T'), description: '' },
    submissions: [],
    revealed: false,
    round: FIRST_ROUND,
    roster: [{ participantId: participantIdOf('me'), submitted: false, connected: true }],
    mySubmission: mine(1, 2, 3),
    finalResult: null,
    ...overrides,
  }
}

describe('needsResend', () => {
  it('is true when my roster entry is missing entirely', () => {
    expect(needsResend(round({ roster: [] }), participantIdOf('me'))).toBe(true)
  })

  it('is false with no round, after reveal, or before I have submitted', () => {
    expect(needsResend(null, participantIdOf('me'))).toBe(false)
    expect(
      needsResend(round({ revealed: true, submissions: [] }), participantIdOf('me')),
    ).toBe(false)
    expect(needsResend(round({ mySubmission: null }), participantIdOf('me'))).toBe(false)
  })
})

describe('roundKey', () => {
  it('identifies one item in one round', () => {
    const round: LiveRound = {
      item: { id: itemIdOf('i1'), title: itemTitleOf('T'), description: '' },
      submissions: [],
      revealed: false,
      round: roundNumberOf(2),
      roster: [],
      mySubmission: null,
      finalResult: null,
    }
    expect(roundKey(round)).toBe('i1:2')
    expect(roundKey({ ...round, round: roundNumberOf(3) })).not.toBe(roundKey(round))
    expect(roundKey({ ...round, item: { ...round.item, id: itemIdOf('i2') } })).not.toBe(
      roundKey(round),
    )
  })
})
