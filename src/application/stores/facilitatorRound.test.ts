import { beforeEach, describe, expect, it } from 'vitest'
import { FRESH_ROUND, roundFor } from '../../domain/round'
import {
  estimateOf,
  facilitatorRoundOf,
  finalizedItemOf,
  itemIdOf,
  itemOf,
  roundNumberOf,
} from '../../domain/testFixtures'
import { FIRST_ROUND } from '../../domain/roundNumber'
import type { FacilitatorRound } from '../../domain/types'
import { useFacilitatorRoundStore } from './facilitatorRound'

const ITEM = itemIdOf('i1')
const OTHER = itemIdOf('i2')
const active = itemOf({ id: 'i1' })

const store = () => useFacilitatorRoundStore.getState()
const roundOf = (id = ITEM) => roundFor(store().rounds, id)
const seed = (round: FacilitatorRound) =>
  useFacilitatorRoundStore.setState({ rounds: new Map([[ITEM, round]]) })

beforeEach(() => store().clear())

describe('applyRemoteEstimate', () => {
  it("records incoming submissions on the active item's round, upserting by participantId", () => {
    store().applyRemoteEstimate(active, ITEM, estimateOf('a'), FIRST_ROUND)
    store().applyRemoteEstimate(active, ITEM, estimateOf('a', 1, 2, 9), FIRST_ROUND)
    store().applyRemoteEstimate(active, ITEM, estimateOf('b'), FIRST_ROUND)

    const { submissions } = roundOf()
    expect(submissions).toHaveLength(2)
    expect(submissions[0]).toMatchObject({ participantId: 'a', worst: 9 })
  })

  it('drops a straggler for an item that is no longer the active one', () => {
    store().applyRemoteEstimate(
      active,
      itemIdOf('a-finalized-item'),
      estimateOf('a'),
      FIRST_ROUND,
    )
    expect(store().rounds.size).toBe(0)
  })

  it('ignores submissions once the round is revealed or the item finalized', () => {
    seed(facilitatorRoundOf({ revealed: true }))
    store().applyRemoteEstimate(active, ITEM, estimateOf('a'), FIRST_ROUND)
    expect(roundOf().submissions).toEqual([])

    store().clear()
    store().applyRemoteEstimate(
      finalizedItemOf({ id: 'i1' }),
      ITEM,
      estimateOf('a'),
      FIRST_ROUND,
    )
    expect(roundOf()).toBe(FRESH_ROUND)
  })

  it('is a no-op when no item is active', () => {
    store().applyRemoteEstimate(undefined, ITEM, estimateOf('a'), FIRST_ROUND)
    expect(store().rounds.size).toBe(0)
  })

  it("drops a submission for another round than the item's (a stale send from before a Retry)", () => {
    seed(facilitatorRoundOf({ round: roundNumberOf(2) }))
    store().applyRemoteEstimate(active, ITEM, estimateOf('a'), roundNumberOf(1))
    expect(roundOf().submissions).toEqual([])

    store().applyRemoteEstimate(active, ITEM, estimateOf('a'), roundNumberOf(2))
    expect(roundOf().submissions).toHaveLength(1)
  })
})

describe('revealRound and retryRound', () => {
  it('reveal flips the flag on the target item only', () => {
    store().revealRound(ITEM)
    expect(roundOf().revealed).toBe(true)
    expect(roundOf(OTHER)).toBe(FRESH_ROUND)
  })

  it('retry clears the submissions and the revealed flag, and bumps the round', () => {
    seed(
      facilitatorRoundOf({
        round: roundNumberOf(3),
        revealed: true,
        submissions: [estimateOf('a')],
      }),
    )
    store().retryRound(ITEM)
    store().retryRound(ITEM)
    expect(roundOf()).toEqual({ round: 5, revealed: false, submissions: [] })
  })
})

describe('clear', () => {
  it('forgets every round', () => {
    store().revealRound(ITEM)
    store().clear()
    expect(store().rounds.size).toBe(0)
  })
})
