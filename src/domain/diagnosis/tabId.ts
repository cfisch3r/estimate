import type { Result } from '../result'

declare const TabIdBrand: unique symbol

/** Which browser tab recorded a diagnosis entry. The brand is compile-time
 *  only, so it stays a plain string in storage. */
export type TabId = string & { readonly [TabIdBrand]: true }

export function createTabId(raw: string): Result<TabId, 'blank'> {
  if (raw.trim().length === 0) return { ok: false, error: 'blank' }
  return { ok: true, value: raw as TabId }
}
