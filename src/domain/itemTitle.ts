import type { Result } from './result'

declare const ItemTitleBrand: unique symbol

/** What an item is called in the list, the panel and the summary. Only
 *  producible via createItemTitle(); the brand is compile-time only, so it
 *  stays a plain string on the wire and in session files. */
export type ItemTitle = string & { readonly [ItemTitleBrand]: true }

/** Trims `raw`; refuses a title that is empty after trimming. */
export function createItemTitle(raw: string): Result<ItemTitle, 'empty'> {
  const title = raw.trim()
  if (title.length === 0) return { ok: false, error: 'empty' }
  return { ok: true, value: title as ItemTitle }
}
