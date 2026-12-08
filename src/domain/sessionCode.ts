import type { Result } from './estimate'

declare const SessionCodeBrand: unique symbol

/** The code a live session is joined by, which doubles as its peer room id. The
 *  brand is compile-time only, so it stays a plain string on the wire. */
export type SessionCode = string & { readonly [SessionCodeBrand]: true }

/** Codes are shared out of band, so stray whitespace and lower case are
 *  tolerated; refuses a code that is empty after trimming. */
export function parseSessionCode(raw: string): Result<SessionCode, 'empty'> {
  const code = raw.trim().toUpperCase()
  if (code.length === 0) return { ok: false, error: 'empty' }
  return { ok: true, value: code as SessionCode }
}
