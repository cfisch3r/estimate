import { describe, expect, it } from 'vitest'
import { aggregateEstimates } from '../../../domain/estimate'
import {
  aggregateOf,
  estimateOf,
  facilitatorRoundOf,
  itemOf,
} from '../../../domain/testFixtures'
import { revealPanelView } from './revealPanelView'

const finalResult = aggregateOf(2, 3, 6)
const submissions = [estimateOf('a'), estimateOf('b')]

describe('revealPanelView', () => {
  it('waits for estimates while the round is open', () => {
    expect(revealPanelView(itemOf(), facilitatorRoundOf({ submissions }))).toEqual({
      phase: 'open',
      submittedCount: 2,
    })
  })

  it('shows the aggregated range for review once revealed', () => {
    expect(
      revealPanelView(itemOf(), facilitatorRoundOf({ submissions, revealed: true })),
    ).toEqual({
      phase: 'revealed',
      submittedCount: 2,
      range: aggregateEstimates(submissions),
      finalized: false,
    })
  })

  it('shows no range for a revealed round nobody submitted to', () => {
    expect(
      revealPanelView(itemOf(), facilitatorRoundOf({ revealed: true })),
    ).toMatchObject({ range: null })
  })

  it('marks a revealed item finalized once it is', () => {
    expect(
      revealPanelView(
        itemOf({ finalResult }),
        facilitatorRoundOf({ submissions, revealed: true }),
      ),
    ).toMatchObject({ phase: 'revealed', finalized: true })
  })

  it('shows the saved range for an item finalized before the load', () => {
    expect(revealPanelView(itemOf({ finalResult }), facilitatorRoundOf())).toEqual({
      phase: 'finalizedEarlier',
      range: finalResult,
    })
  })
})
