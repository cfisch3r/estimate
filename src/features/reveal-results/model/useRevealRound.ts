import {
  useConnectionStore,
  useFacilitatorRoundStore,
  useRevealActions,
} from '../../../application'
import { roundFor } from '../../../domain/round'
import type { RefObject } from 'react'
import type { ActionResult } from '../../../domain/estimate'
import type { Item } from '../../../domain/types'
import { buildFacilitatorRows, type FacilitatorRow } from '../lib/facilitatorRows'
import { revealPanelView, type RevealPanelView } from '../lib/revealPanelView'
import { useFocusOnNewRound } from './useFocusOnNewRound'

interface RevealRound {
  /** Who the facilitator is waiting on, labelled, with submitted values. */
  roster: FacilitatorRow[]
  reveal: () => void
  retry: () => void
  finalize: () => ActionResult
  /** Finalize, and move on only if that worked. */
  finalizeAndAdvance: () => void
  view: RevealPanelView
  /** For the participants label, which takes focus when a new round starts. */
  participantsRef: RefObject<HTMLSpanElement | null>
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
  const participantsRef = useFocusOnNewRound<HTMLSpanElement>(item.id, round.round)

  return {
    roster: buildFacilitatorRows(round, participantNames),
    ...actions,
    finalizeAndAdvance: () => {
      if (actions.finalize().ok) onAdvance()
    },
    view: revealPanelView(item, round),
    participantsRef,
  }
}
