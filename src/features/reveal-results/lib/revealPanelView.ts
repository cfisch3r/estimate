import { aggregateEstimates, type AggregateValues } from '../../../domain/estimate'
import { isFinalized, livePhaseOf } from '../../../domain/item'
import type { Item } from '../../../domain/types'

/** What the facilitator's live panel shows, by the item's live phase. A
 *  revealed round nobody submitted to has no range. */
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
