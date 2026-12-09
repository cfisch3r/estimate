import type { Result } from './result'

declare const ItemIdBrand: unique symbol

/** Which item an estimate, a round or a selection belongs to. Only producible
 *  via createItemId(); the brand is compile-time only, so it stays a plain
 *  string on the wire and in session files. */
export type ItemId = string & { readonly [ItemIdBrand]: true }

/** Never trims: an id is a key that must match across the item list, estimate
 *  messages and snapshots exactly as it was sent. */
export function createItemId(raw: string): Result<ItemId, 'blank'> {
  if (raw.trim().length === 0) return { ok: false, error: 'blank' }
  return { ok: true, value: raw as ItemId }
}
