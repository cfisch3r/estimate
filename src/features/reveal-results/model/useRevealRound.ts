import {
  useConnectionStore,
  useFacilitatorRoundStore,
  useRevealActions,
} from '../../../application'
import { roundFor } from '../../../domain/round'
import type { ActionResult } from '../../../domain/estimate'
import type { Item } from '../../../domain/types'
import { buildFacilitatorRows, type FacilitatorRow } from '../lib/facilitatorRows'
import { revealPanelView, type RevealPanelView } from '../lib/revealPanelView'

interface RevealRound {
  /** Who the facilitator is waiting on, labelled, with submitted values. */
  roster: FacilitatorRow[]
  reveal: () => void
  retry: () => void
  finalize: () => ActionResult
  /** Finalize, and move on only if that worked. */
  finalizeAndAdvance: () => void
  view: RevealPanelView
  /** The item's round number, bumped by Retry and Reopen. */
  round: number
}

/** The facilitator's reveal panel model for one item: its labelled roster (a view
 *  built from the connection store's announced names) plus the application's
 *  reveal / retry / finalize actions bound to that item. */
export function useRevealRound(
  item: Item,
  onAdvance: () => void = () => {},
): RevealRound {
  const participantNames = useConnectionStore((s) => s.participantNames)
  const round = useFacilitatorRoundStore((s) => roundFor(s.rounds, item.id))
  const actions = useRevealActions(item.id)

  return {
    roster: buildFacilitatorRows(round, participantNames),
    ...actions,
    finalizeAndAdvance: () => {
      if (actions.finalize().ok) onAdvance()
    },
    view: revealPanelView(item, round),
    round: round.round,
  }
}
