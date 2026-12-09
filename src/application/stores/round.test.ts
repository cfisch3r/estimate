import { beforeEach, describe, expect, it } from 'vitest'
import { aggregateEstimates, createEstimate, type Estimate } from '../../domain/estimate'
import { useRoundStore } from './round'
import { useSessionStore } from './session'
import { useConnectionStore } from './connection'
import type { Item } from '../../domain/types'
import {
  aggregateOf,
  participantIdOf,
  itemTitleOf,
  itemIdOf,
} from '../../domain/testFixtures'

function resetStore() {
  useSessionStore.setState({
    lifecycle: { status: 'new' },
    unit: 'days',
    items: [],
    activeItemId: null,
  })
  useConnectionStore.setState({
    mode: 'manual',
    role: 'facilitator',
    participantId: null,
  })
  useRoundStore.setState({ liveRound: null })
}

function makeEstimate(overrides: Partial<Estimate> = {}): Estimate {
  const result = createEstimate({
    participantId: participantIdOf('p1'),
    best: 2,
    likely: 4,
    worst: 8,
    ...overrides,
  })
  if (!result.ok) throw new Error('test fixture invalid')
  return result.value
}

const snapshotItem = {
  id: itemIdOf('item-1'),
  title: itemTitleOf('Retry queue'),
  description: 'backoff',
}

beforeEach(resetStore)

describe('finalizeItem', () => {
  it('records the given aggregate as the item final result', () => {
    const { addItem } = useSessionStore.getState()
    addItem(itemTitleOf('First'))
    addItem(itemTitleOf('Second'))
    const [first] = useSessionStore.getState().items

    useRoundStore
      .getState()
      .finalizeItem(
        first!.id,
        aggregateEstimates([makeEstimate({ best: 2, likely: 5, worst: 8 })]),
      )

    const state = useSessionStore.getState()
    expect(state.items[0]!.finalResult).toMatchObject({ min: 2, expected: 5, max: 8 })
    expect(state.items[1]!.finalResult).toBeNull()
  })
})

describe('applyRemoteEstimate', () => {
  function seedActiveItem(overrides: Partial<Item> = {}) {
    useConnectionStore.setState({ role: 'facilitator' })
    useSessionStore.setState({
      items: [
        {
          id: itemIdOf('i1'),
          title: itemTitleOf('Retry queue'),
          description: '',
          notes: '',
          finalResult: null,
          submissions: [],
          revealed: false,
          round: 0,
          ...overrides,
        },
      ],
      activeItemId: itemIdOf('i1'),
    })
  }

  it('records incoming submissions on the active item, upserting by participantId', () => {
    seedActiveItem()
    const round = useRoundStore.getState()

    round.applyRemoteEstimate(
      itemIdOf('i1'),
      makeEstimate({ participantId: participantIdOf('a') }),
      0,
    )
    round.applyRemoteEstimate(
      itemIdOf('i1'),
      makeEstimate({ participantId: participantIdOf('a'), worst: 9 }),
      0,
    )
    round.applyRemoteEstimate(
      itemIdOf('i1'),
      makeEstimate({ participantId: participantIdOf('b') }),
      0,
    )

    const { submissions } = useSessionStore.getState().items[0]!
    expect(submissions).toHaveLength(2)
    expect(submissions[0]).toMatchObject({
      participantId: participantIdOf('a'),
      worst: 9,
    })
  })

  it('drops a straggler submission whose item is no longer the active one', () => {
    seedActiveItem()
    useRoundStore
      .getState()
      .applyRemoteEstimate(
        itemIdOf('a-finalized-item'),
        makeEstimate({ participantId: participantIdOf('a') }),
        0,
      )
    expect(useSessionStore.getState().items[0]!.submissions).toHaveLength(0)
  })

  it('ignores submissions once the item is revealed or finalized', () => {
    seedActiveItem({ revealed: true })
    useRoundStore
      .getState()
      .applyRemoteEstimate(
        itemIdOf('i1'),
        makeEstimate({ participantId: participantIdOf('a') }),
        0,
      )
    expect(useSessionStore.getState().items[0]!.submissions).toHaveLength(0)
  })

  it('is a no-op when no item is active', () => {
    useSessionStore.setState({ items: [], activeItemId: null })
    useRoundStore.getState().applyRemoteEstimate(itemIdOf('i1'), makeEstimate(), 0)
    expect(useSessionStore.getState().items).toEqual([])
  })

  it('drops a submission whose round does not match the active item’s round (stale peer-join re-broadcast)', () => {
    seedActiveItem({ round: 2 })
    useRoundStore
      .getState()
      .applyRemoteEstimate(
        itemIdOf('i1'),
        makeEstimate({ participantId: participantIdOf('a') }),
        1,
      )
    expect(useSessionStore.getState().items[0]!.submissions).toHaveLength(0)
  })

  it('records a submission whose round matches the active item’s round', () => {
    seedActiveItem({ round: 2 })
    useRoundStore
      .getState()
      .applyRemoteEstimate(
        itemIdOf('i1'),
        makeEstimate({ participantId: participantIdOf('a') }),
        2,
      )
    expect(useSessionStore.getState().items[0]!.submissions).toHaveLength(1)
  })
})

describe('revealRound / retryRound / finalizeLiveItem (facilitator)', () => {
  function seed(overrides: Partial<Item> = {}) {
    useConnectionStore.setState({ role: 'facilitator' })
    useSessionStore.setState({
      items: [
        {
          id: itemIdOf('i1'),
          title: itemTitleOf('Retry queue'),
          description: '',
          notes: '',
          finalResult: null,
          submissions: [],
          revealed: false,
          round: 0,
          ...overrides,
        },
        {
          id: itemIdOf('i2'),
          title: itemTitleOf('Next'),
          description: '',
          notes: '',
          finalResult: null,
          submissions: [],
          revealed: false,
          round: 0,
        },
      ],
      activeItemId: itemIdOf('i1'),
    })
  }

  it('revealRound flips the flag on the target item', () => {
    seed()
    useRoundStore.getState().revealRound(itemIdOf('i1'))
    expect(useSessionStore.getState().items[0]!.revealed).toBe(true)
  })

  it('retryRound clears submissions and the revealed flag', () => {
    seed({
      revealed: true,
      submissions: [makeEstimate({ participantId: participantIdOf('a') })],
    })
    useRoundStore.getState().retryRound(itemIdOf('i1'))
    expect(useSessionStore.getState().items[0]!).toMatchObject({
      revealed: false,
      submissions: [],
    })
  })

  it('retryRound bumps the round counter', () => {
    seed({ round: 3 })
    useRoundStore.getState().retryRound(itemIdOf('i1'))
    useRoundStore.getState().retryRound(itemIdOf('i1'))
    expect(useSessionStore.getState().items[0]!.round).toBe(5)
  })

  it('retryRound clears a finalized item’s recorded range (reopen)', () => {
    const finalized = aggregateOf(1, 2, 3)
    seed({ revealed: true, finalResult: finalized })

    // retryRound also backs the confirm-guarded "Reopen item" control for an
    // already-finalized item, so the stale range must not survive the reopen.
    useRoundStore.getState().retryRound(itemIdOf('i1'))

    expect(useSessionStore.getState().items[0]!.finalResult).toBeNull()
  })
})

describe('submitEstimate', () => {
  beforeEach(() => {
    useConnectionStore.setState({ participantId: participantIdOf('me-123') })
    useRoundStore.setState({
      liveRound: {
        item: snapshotItem,
        submissions: [],
        revealed: false,
        round: 0,
        roster: [],
        mySubmission: null,
        finalResult: null,
      },
    })
  })

  it('records the estimate as the own submission, keeping it out of the unrevealed round', () => {
    useRoundStore.getState().submitEstimate(
      makeEstimate({
        participantId: participantIdOf('me-123'),
        best: 3,
        likely: 5,
        worst: 8,
      }),
    )

    const round = useRoundStore.getState().liveRound!
    expect(round.mySubmission).toMatchObject({ best: 3, likely: 5, worst: 8 })
    expect(round.submissions).toEqual([])
  })

  it('replaces the earlier submission on a revise', () => {
    useRoundStore.getState().submitEstimate(
      makeEstimate({
        participantId: participantIdOf('me-123'),
        best: 3,
        likely: 5,
        worst: 8,
      }),
    )
    useRoundStore.getState().submitEstimate(
      makeEstimate({
        participantId: participantIdOf('me-123'),
        best: 3,
        likely: 5,
        worst: 13,
      }),
    )

    const round = useRoundStore.getState().liveRound!
    expect(round.mySubmission).toMatchObject({ best: 3, likely: 5, worst: 13 })
  })

  it('is a no-op when there is no active round', () => {
    useRoundStore.setState({ liveRound: null })
    useRoundStore.getState().submitEstimate(makeEstimate())
    expect(useRoundStore.getState().liveRound).toBeNull()
  })
})

describe('clearRound', () => {
  it('drops the participant-side round view', () => {
    useRoundStore.setState({
      liveRound: {
        item: snapshotItem,
        submissions: [],
        revealed: false,
        round: 0,
        roster: [],
        mySubmission: null,
        finalResult: null,
      },
    })

    useRoundStore.getState().clearRound()

    expect(useRoundStore.getState().liveRound).toBeNull()
  })
})
