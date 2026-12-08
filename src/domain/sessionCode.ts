import type { Result } from './estimate'

declare const SessionCodeBrand: unique symbol

/** The code a live session is joined by, which doubles as its peer room id. The
 *  brand is compile-time only, so it stays a plain string on the wire. */
export type SessionCode = string & { readonly [SessionCodeBrand]: true }

// Crockford base32 minus the ambiguous glyphs (0/O, 1/I/L) so a code that is
// read aloud or copied by hand round-trips cleanly.
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTVWXYZ'
const CODE_LENGTH = 6

// Largest multiple of ALPHABET.length that fits in a byte; bytes at or above it
// are rejected so every character is equally likely (no modulo bias).
const REJECT_THRESHOLD = Math.floor(256 / ALPHABET.length) * ALPHABET.length

/** Codes are shared out of band, so stray whitespace and lower case are
 *  tolerated; refuses a code that is empty after trimming. */
export function parseSessionCode(raw: string): Result<SessionCode, 'empty'> {
  const code = raw.trim().toUpperCase()
  if (code.length === 0) return { ok: false, error: 'empty' }
  return { ok: true, value: code as SessionCode }
}

/** A new session code, built from the bytes `randomByte` returns (0–255). */
export function buildSessionCode(randomByte: () => number): SessionCode {
  let code = ''
  while (code.length < CODE_LENGTH) {
    const byte = randomByte()
    if (byte < REJECT_THRESHOLD) code += ALPHABET.charAt(byte % ALPHABET.length)
  }
  return code as SessionCode
}
