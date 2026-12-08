import type { Result } from './estimate'

declare const DisplayNameBrand: unique symbol

/** A participant's name as everyone in the session sees it. Only producible via
 *  createDisplayName(); the brand is compile-time only, so it stays a plain
 *  string on the wire. */
export type DisplayName = string & { readonly [DisplayNameBrand]: true }

/** Long enough for any real name, short enough that a hostile peer can't bloat
 *  every client's roster with a multi-megabyte string. */
export const MAX_DISPLAY_NAME_LENGTH = 80

export const FACILITATOR_DISPLAY_NAME = 'Facilitator' as DisplayName

/** Trims `raw` and cuts it to the maximum length; refuses a name that is empty
 *  after trimming. Cuts whole code points, so an emoji is never split in half. */
export function createDisplayName(raw: string): Result<DisplayName, 'empty'> {
  const name = Array.from(raw.trim()).slice(0, MAX_DISPLAY_NAME_LENGTH).join('')
  if (name.length === 0) return { ok: false, error: 'empty' }
  return { ok: true, value: name as DisplayName }
}
