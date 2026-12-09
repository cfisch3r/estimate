import type { ItemId } from '../../domain/itemId'
import type { ActionResult, Estimate } from '../../domain/estimate'
import { finalResultFor } from '../../domain/finalResult'
import { useRoundStore } from '../stores'

/** Aggregate `submissions` into item `id`'s final result and record it. The one
 *  finalize step shared by Live mode (collected submissions) and Manual mode (the
 *  facilitator's own estimate). Reads the store at call time. */
export function finalizeWith(id: ItemId, submissions: Estimate[]): ActionResult {
  const result = finalResultFor(submissions)
  if (!result.ok) return result
  useRoundStore.getState().finalizeItem(id, result.value)
  return { ok: true }
}
