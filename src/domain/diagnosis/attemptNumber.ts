import type { Result } from '../result'

declare const AttemptNumberBrand: unique symbol

/** Numbers the WebRTC attempts of one tab, from 1 in the order they began. The
 *  brand is compile-time only, so it stays a plain number in storage. */
export type AttemptNumber = number & { readonly [AttemptNumberBrand]: true }

export function createAttemptNumber(
  raw: number,
): Result<AttemptNumber, 'not-positive-integer'> {
  if (!Number.isInteger(raw) || raw < 1)
    return { ok: false, error: 'not-positive-integer' }
  return { ok: true, value: raw as AttemptNumber }
}
