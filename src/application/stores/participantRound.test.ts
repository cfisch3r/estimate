import { beforeEach, describe, expect, it } from 'vitest'
import { estimateOf, itemIdOf, itemTitleOf } from '../../domain/testFixtures'
import { FIRST_ROUND } from '../../domain/roundNumber'
import type { LiveRound } from '../../domain/types'
import { useParticipantRoundStore } from './participantRound'

const liveRound: LiveRound = {
  item: {
    id: itemIdOf('item-1'),
    title: itemTitleOf('Retry queue'),
    description: 'backoff',
  },
  submissions: [],
  revealed: false,
  round: FIRST_ROUND,
  roster: [],
  mySubmission: null,
  finalResult: null,
}

beforeEach(() => useParticipantRoundStore.setState({ liveRound }))

describe('submitEstimate', () => {
  it('records the estimate as the own submission, keeping it out of the unrevealed round', () => {
    useParticipantRoundStore.getState().submitEstimate(estimateOf('me', 3, 5, 8))

    const round = useParticipantRoundStore.getState().liveRound!
    expect(round.mySubmission).toMatchObject({ best: 3, likely: 5, worst: 8 })
    expect(round.submissions).toEqual([])
  })

  it('replaces the earlier submission on a revise', () => {
    useParticipantRoundStore.getState().submitEstimate(estimateOf('me', 3, 5, 8))
    useParticipantRoundStore.getState().submitEstimate(estimateOf('me', 3, 5, 13))

    expect(useParticipantRoundStore.getState().liveRound!.mySubmission).toMatchObject({
      worst: 13,
    })
  })

  it('is a no-op when there is no active round', () => {
    useParticipantRoundStore.setState({ liveRound: null })
    useParticipantRoundStore.getState().submitEstimate(estimateOf('me'))
    expect(useParticipantRoundStore.getState().liveRound).toBeNull()
  })
})

describe('clear', () => {
  it('drops the round view', () => {
    useParticipantRoundStore.getState().clear()
    expect(useParticipantRoundStore.getState().liveRound).toBeNull()
  })
})
