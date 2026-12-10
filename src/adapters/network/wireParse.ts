import {
  createAggregateResult,
  createEstimate,
  estimateErrorText,
  isEstimationUnit,
  type AggregateResult,
  type Estimate,
  type EstimationUnit,
  type EstimateValues,
  type Result,
} from '../../domain/estimate'
import { createDisplayName } from '../../domain/displayName'
import { createParticipantId } from '../../domain/participantId'
import { createRoundNumber, type RoundNumber } from '../../domain/roundNumber'
import type { ParticipantAnnounce } from '../../domain/types'

/** The wire layer's anti-corruption boundary for estimates: every estimate that
 *  crosses the network — an incoming peer message or a snapshot's frozen
 *  submissions — becomes an `Estimate` only through `createParticipantId()` and
 *  `createEstimate()`, never by trusting the payload's shape.
 *
 *  Reading an untrusted payload can throw (null, a hostile getter); that throw
 *  must not escape, so it is caught and reported as a validation failure.
 *  Either way the reason is a sentence: the network layer only logs it or
 *  throws it back to the sender. */
export function parseWireEstimate(input: unknown): Result<Estimate> {
  try {
    const { participantId } = input as { participantId: unknown }
    const id =
      typeof participantId === 'string' ? createParticipantId(participantId) : null
    if (!id?.ok) return { ok: false, error: 'participantId must not be blank' }
    const result = createEstimate({
      ...(input as EstimateValues),
      participantId: id.value,
    })
    return result.ok ? result : { ok: false, error: estimateErrorText(result.error) }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

/** A peer's estimation unit, or `fallback` when it is missing or unknown (an
 *  older facilitator build mid-deploy) — tolerated rather than dropping the
 *  whole snapshot. */
export function parseWireUnit(input: unknown, fallback: EstimationUnit): EstimationUnit {
  return isEstimationUnit(input) ? input : fallback
}

/** A peer's round number; it becomes a `RoundNumber` only through
 *  `createRoundNumber()`. */
export function parseWireRound(input: unknown): Result<RoundNumber> {
  const round = typeof input === 'number' ? createRoundNumber(input) : null
  return round?.ok ? round : { ok: false, error: 'no whole-number round' }
}

/** A snapshot's final result, or null when it is missing (an older facilitator
 *  build), null (a pending item) or breaks a rule. It becomes an
 *  `AggregateResult` only through `createAggregateResult()`, like a final result
 *  read from a session file; a bad value never drops the whole snapshot. */
export function parseWireFinalResult(input: unknown): AggregateResult | null {
  if (input === undefined || input === null) return null
  const result = readFinalResult(input)
  if (result.ok) return result.value
  console.warn('Dropping malformed final result in incoming snapshot:', result.error)
  return null
}

function readFinalResult(input: unknown): ReturnType<typeof createAggregateResult> {
  if (typeof input !== 'object' || input === null) {
    return { ok: false, error: 'is not an object' }
  }
  const { min, expected, max, ci90 } = input as Record<string, unknown>
  if (![min, expected, max, ci90].every((value) => typeof value === 'number')) {
    return { ok: false, error: 'is missing a number' }
  }
  return createAggregateResult({
    min: min as number,
    expected: expected as number,
    max: max as number,
    ci90: ci90 as number,
  })
}

/** A peer's announce, or null when its participant id is blank or its name is
 *  not a display name. The id is checked as `parseWireEstimate()` checks it, so
 *  an announce can only key an entry a real submission could also key. */
export function parseWireAnnounce(input: unknown): ParticipantAnnounce | null {
  if (typeof input !== 'object' || input === null) return null
  const { participantId, name } = input as Record<string, unknown>
  if (typeof participantId !== 'string' || typeof name !== 'string') return null
  const id = createParticipantId(participantId)
  const displayName = createDisplayName(name)
  return id.ok && displayName.ok
    ? { participantId: id.value, name: displayName.value }
    : null
}
