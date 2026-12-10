import { describe, expect, it } from 'vitest'
import {
  FRESH_ROUND,
  canFinalizeLive,
  isNewRound,
  nextRound,
  roundFor,
  acceptRemoteEstimate,
  adoptSnapshot,
  recordOwnSubmission,
  roundReveal,
  upsertByParticipant,
} from './round'
import {
  aggregateOf,
  estimateOf,
  facilitatorRoundOf,
  finalizedItemOf,
  itemOf,
  type RevealOverrides,
  participantIdOf,
  itemTitleOf,
  itemIdOf,
  sessionNameOf,
  roundNumberOf,
} from './testFixtures'
import { FIRST_ROUND } from './roundNumber'
import type { LiveRound, SessionSnapshot } from './types'

describe('roundReveal', () => {
  it('keeps the submissions of a revealed round', () => {
    const submissions = [estimateOf('a')]
    expect(roundReveal(true, submissions)).toEqual({ revealed: true, submissions })
  })

  it('drops the submissions of a round not revealed yet', () => {
    expect(roundReveal(false, [estimateOf('a')])).toEqual({
      revealed: false,
      submissions: [],
    })
  })
})

describe('upsertByParticipant', () => {
  it('does not mutate its input', () => {
    const list = [estimateOf('a')]
    upsertByParticipant(list, estimateOf('a', 4, 5, 6))
    expect(list).toEqual([estimateOf('a')])
  })
})

describe('isNewRound', () => {
  it('is a new round when the same item moved to another round', () => {
    expect(
      isNewRound(
        { itemId: itemIdOf('a'), round: FIRST_ROUND },
        { itemId: itemIdOf('a'), round: roundNumberOf(1) },
      ),
    ).toBe(true)
  })

  it('is not a new round for the same round, or for another item', () => {
    expect(
      isNewRound(
        { itemId: itemIdOf('a'), round: roundNumberOf(1) },
        { itemId: itemIdOf('a'), round: roundNumberOf(1) },
      ),
    ).toBe(false)
    expect(
      isNewRound(
        { itemId: itemIdOf('a'), round: FIRST_ROUND },
        { itemId: itemIdOf('b'), round: roundNumberOf(1) },
      ),
    ).toBe(false)
  })
})

describe('roundFor', () => {
  it("gives an item's own round, or the fresh round when it has none", () => {
    const round = facilitatorRoundOf({ round: roundNumberOf(2) })
    const rounds = new Map([[itemIdOf('a'), round]])
    expect(roundFor(rounds, itemIdOf('a'))).toBe(round)
    expect(roundFor(rounds, itemIdOf('b'))).toBe(FRESH_ROUND)
  })
})

describe('nextRound', () => {
  it('starts the next round open and empty', () => {
    expect(
      nextRound(
        facilitatorRoundOf({
          round: roundNumberOf(1),
          revealed: true,
          submissions: [estimateOf('a')],
        }),
      ),
    ).toEqual({ round: roundNumberOf(2), revealed: false, submissions: [] })
  })
})

describe('canFinalizeLive', () => {
  it('allows finalizing only a revealed round', () => {
    expect(canFinalizeLive(facilitatorRoundOf({ revealed: true }))).toEqual({ ok: true })
    expect(canFinalizeLive(FRESH_ROUND)).toEqual({
      ok: false,
      error: 'Reveal the round first.',
    })
  })
})

describe('acceptRemoteEstimate', () => {
  const active = itemOf({ id: 'i1' })
  const current = facilitatorRoundOf({
    round: roundNumberOf(1),
    submissions: [estimateOf('a')],
  })
  const rounds = new Map([[itemIdOf('i1'), current]])
  const incoming = estimateOf('b')

  it('drops an estimate when there is no active item', () => {
    expect(
      acceptRemoteEstimate(undefined, rounds, itemIdOf('i1'), incoming, roundNumberOf(1)),
    ).toBeNull()
  })

  it('records an estimate for the active item and round', () => {
    expect(
      acceptRemoteEstimate(active, rounds, itemIdOf('i1'), incoming, roundNumberOf(1)),
    ).toEqual({
      ...current,
      submissions: [estimateOf('a'), incoming],
    })
  })

  it("records into the active item's round, starting a fresh one when it has none", () => {
    const otherRounds = new Map([
      [itemIdOf('i2'), facilitatorRoundOf({ round: roundNumberOf(4) })],
    ])
    expect(
      acceptRemoteEstimate(active, otherRounds, itemIdOf('i1'), incoming, FIRST_ROUND),
    ).toEqual({ round: FIRST_ROUND, revealed: false, submissions: [incoming] })
  })

  it('drops an estimate for another item or another round', () => {
    expect(
      acceptRemoteEstimate(active, rounds, itemIdOf('i2'), incoming, roundNumberOf(1)),
    ).toBeNull()
    expect(
      acceptRemoteEstimate(active, rounds, itemIdOf('i1'), incoming, FIRST_ROUND),
    ).toBeNull()
  })

  it('drops an estimate once the round is revealed or the item finalized', () => {
    const revealed = facilitatorRoundOf({ round: roundNumberOf(1), revealed: true })
    expect(
      acceptRemoteEstimate(
        active,
        new Map([[itemIdOf('i1'), revealed]]),
        itemIdOf('i1'),
        incoming,
        roundNumberOf(1),
      ),
    ).toBeNull()
    expect(
      acceptRemoteEstimate(
        finalizedItemOf({ id: 'i1' }),
        rounds,
        itemIdOf('i1'),
        incoming,
        roundNumberOf(1),
      ),
    ).toBeNull()
  })
})

describe('recordOwnSubmission', () => {
  const round: LiveRound = {
    item: { id: itemIdOf('i1'), title: itemTitleOf('T'), description: '' },
    submissions: [],
    revealed: false,
    round: FIRST_ROUND,
    roster: [],
    mySubmission: null,
    finalResult: null,
  }

  it('is a no-op without an active round', () => {
    expect(recordOwnSubmission(null, estimateOf('me'))).toBeNull()
  })

  it('records the estimate as the own submission only, keeping the round unrevealed', () => {
    const mine = estimateOf('me')
    expect(recordOwnSubmission(round, mine)).toEqual({
      ...round,
      mySubmission: mine,
      finalResult: null,
      submissions: [],
    })
  })

  it('replaces the previous own submission when revising', () => {
    const first = estimateOf('me', 1, 2, 3)
    const revised = estimateOf('me', 4, 5, 6)
    const after = recordOwnSubmission(recordOwnSubmission(round, first), revised)
    expect(after?.mySubmission).toEqual(revised)
    expect(after?.submissions).toEqual([])
  })
})

const currentItem = {
  id: itemIdOf('i1'),
  title: itemTitleOf('Retry queue'),
  description: 'backoff',
}

function snapshotOf(overrides: RevealOverrides<SessionSnapshot> = {}): SessionSnapshot {
  return {
    currentItem,
    sessionName: sessionNameOf('Sprint 42'),
    unit: 'weeks',
    revealed: false,
    round: FIRST_ROUND,
    roster: [{ participantId: participantIdOf('a'), submitted: true, connected: true }],
    submissions: [],
    finalizedItemIds: [],
    finalResult: null,
    ...overrides,
  }
}

function roundOf(overrides: RevealOverrides<LiveRound> = {}): LiveRound {
  return {
    item: currentItem,
    submissions: [],
    revealed: false,
    round: FIRST_ROUND,
    roster: [],
    mySubmission: null,
    finalResult: null,
    ...overrides,
  }
}

describe('adoptSnapshot', () => {
  it('clears the final result when a reopen snapshot arrives', () => {
    const next = adoptSnapshot(
      roundOf({ finalResult: aggregateOf(2, 3, 6) }),
      snapshotOf({ round: roundNumberOf(1), finalResult: null }),
    )
    expect(next?.finalResult).toBeNull()
  })

  it("takes the revealed round's submissions from the snapshot", () => {
    const submissions = [estimateOf('a')]
    const next = adoptSnapshot(null, snapshotOf({ revealed: true, submissions }))
    expect(next).toMatchObject({ revealed: true, submissions })
  })

  it('drops the own submission when a retry was missed along with the reveal', () => {
    const previous = roundOf({
      revealed: false,
      submissions: [],
      round: FIRST_ROUND,
      mySubmission: estimateOf('me'),
      finalResult: null,
    })
    const next = adoptSnapshot(
      previous,
      snapshotOf({ revealed: true, submissions: [], round: roundNumberOf(2) }),
    )
    expect(next).toMatchObject({
      revealed: true,
      round: roundNumberOf(2),
      mySubmission: null,
    })
  })
})
