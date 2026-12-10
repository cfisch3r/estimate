import type { Result } from './result'

declare const RoundNumberBrand: unique symbol

/** Numbers the rounds of one item from 0; Retry and Reopen move to the next.
 *  The brand is compile-time only, so it stays a plain number on the wire. */
export type RoundNumber = number & { readonly [RoundNumberBrand]: true }

export function createRoundNumber(
  raw: number,
): Result<RoundNumber, 'not-non-negative-integer'> {
  if (!Number.isSafeInteger(raw) || raw < 0)
    return { ok: false, error: 'not-non-negative-integer' }
  return { ok: true, value: raw as RoundNumber }
}

export const FIRST_ROUND = 0 as RoundNumber

export function nextRoundNumber(current: RoundNumber): RoundNumber {
  return (current + 1) as RoundNumber
}
