import type { ItemId } from './itemId'
import type { AggregateResult } from './estimate'
import type { ItemTitle } from './itemTitle'
import type { Item } from './types'

/** Whether an item's estimate has been finalized — narrows `finalResult` to
 *  non-null, so callers don't re-spell the `!== null` test. */
export function isFinalized(item: Item): item is Item & { finalResult: AggregateResult } {
  return item.finalResult !== null
}

/** Where an item stands in a live session, from its round state:
 *  - `revealed`: this session's round is revealed (finalized or not);
 *  - `finalizedEarlier`: finalized with no round revealed. Finalizing live
 *    always follows a reveal, so only an item finalized before the session
 *    started (a loaded session file) gets here; a submission would be dropped;
 *  - `open`: a round is open for estimates.
 *  Works on a facilitator's `Item` and a participant's `LiveRound` alike. */
export type LivePhase =
  | { phase: 'revealed' }
  | { phase: 'finalizedEarlier'; finalResult: AggregateResult }
  | { phase: 'open' }

export function livePhaseOf(state: {
  revealed: boolean
  finalResult: AggregateResult | null
}): LivePhase {
  if (state.revealed) return { phase: 'revealed' }
  if (state.finalResult !== null) {
    return { phase: 'finalizedEarlier', finalResult: state.finalResult }
  }
  return { phase: 'open' }
}

/** The id of the first item that still needs an estimate, or null if none. */
export function firstPendingItemId(items: Item[]): ItemId | null {
  const pending = items.find((item) => !isFinalized(item))
  return pending ? pending.id : null
}

/** The part of the session an item-list edit can change. */
export interface ItemList {
  items: Item[]
  activeItemId: ItemId | null
}

/** Append a new item. The caller supplies the id (generating one is an
 *  effect). Adding the first item to an empty workspace selects it, so the
 *  panel switches from the "add an item" empty state to the widget. */
export function appendItem(
  state: ItemList,
  draft: { id: ItemId; title: ItemTitle; description: string },
): ItemList {
  const item: Item = {
    id: draft.id,
    title: draft.title,
    description: draft.description,
    notes: '',
    finalResult: null,
    submissions: [],
    revealed: false,
    round: 0,
  }
  return {
    items: [...state.items, item],
    activeItemId: state.activeItemId ?? item.id,
  }
}

/** Remove item `id`. If it was the active one, fall back to the next pending
 *  item so the panel doesn't drop to the empty state while work remains. */
export function removeItemFrom(state: ItemList, id: ItemId): ItemList {
  const items = state.items.filter((item) => item.id !== id)
  if (state.activeItemId !== id) return { items, activeItemId: state.activeItemId }
  return { items, activeItemId: firstPendingItemId(items) }
}

/** Move the item at `fromIndex` to `toIndex`. An out-of-range `fromIndex` is a
 *  no-op (`null`). A `toIndex` past the end appends; a negative one counts back
 *  from the end, as `splice` does. */
export function moveItem(
  items: Item[],
  fromIndex: number,
  toIndex: number,
): Item[] | null {
  const moved = items[fromIndex]
  if (!moved) return null
  const next = [...items]
  next.splice(fromIndex, 1)
  next.splice(toIndex, 0, moved)
  return next
}

/** Merge `patch` into the item with id `id`, leaving the others untouched. */
export function updateItem(items: Item[], id: ItemId, patch: Partial<Item>): Item[] {
  return items.map((item) => (item.id === id ? { ...item, ...patch } : item))
}

export function renameItem(items: Item[], id: ItemId, title: ItemTitle): Item[] {
  return updateItem(items, id, { title })
}
