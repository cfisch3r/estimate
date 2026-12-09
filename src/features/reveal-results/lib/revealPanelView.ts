import { aggregateEstimates, type AggregateValues } from '../../../domain/estimate'
import { isFinalized, livePhaseOf } from '../../../domain/item'
import type { Item } from '../../../domain/types'

export type RevealPanelView =
  | { phase: 'open'; submittedCount: number }
  | {
      phase: 'revealed'
      submittedCount: number
      range: AggregateValues | null
      finalized: boolean
    }
  | { phase: 'finalizedEarlier'; range: AggregateValues }

export function revealPanelView(item: Item): RevealPanelView {
  const live = livePhaseOf(item)
  const submittedCount = item.submissions.length
  switch (live.phase) {
    case 'finalizedEarlier':
      return { phase: 'finalizedEarlier', range: live.finalResult }
    case 'revealed':
      return {
        phase: 'revealed',
        submittedCount,
        range: submittedCount > 0 ? aggregateEstimates(item.submissions) : null,
        finalized: isFinalized(item),
      }
    case 'open':
      return { phase: 'open', submittedCount }
  }
}
