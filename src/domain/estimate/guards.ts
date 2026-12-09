import type {
  EstimationUnit,
  GuardResult,
  UncertaintyGuidance,
  UncertaintyLevel,
} from './types'
import type { Estimate, ValidEstimateValues } from './estimate'
import { median } from './aggregate'
import { UNCERTAINTY_GUIDANCE, UNIT_GRANULARITY } from './types'

/** PRD §5 "symmetric range" nudge: fires when (Likely-Best) and (Worst-Likely) are
 *  close to equal, which usually means the worst case hasn't been given the extra
 *  room software estimates need. A gentle nudge, not a block. */
export function checkSymmetricRange(
  { best, likely, worst }: ValidEstimateValues,
  tolerance = 0.15,
): GuardResult {
  const totalRange = worst - best
  // Best, likely and worst may all be equal: a range with no width has no spans
  // to compare.
  if (totalRange === 0) {
    return { fired: false }
  }
  const bestSpan = likely - best
  const worstSpan = worst - likely
  const deviationPct = Math.abs(bestSpan - worstSpan) / totalRange
  return { fired: deviationPct <= tolerance, deviationPct }
}

/** PRD §5 "false precision" nudge: fires when a value isn't a multiple of
 *  `unit`'s expected rounding granularity (UNIT_GRANULARITY in types.ts). */
export function checkFalsePrecision(value: number, unit: EstimationUnit): GuardResult {
  const granularity = UNIT_GRANULARITY[unit]
  const epsilon = 1e-9
  const remainder = Math.abs(value % granularity)
  const distanceToNearestMultiple = Math.min(remainder, granularity - remainder)
  const deviationPct = distanceToNearestMultiple / granularity
  return { fired: deviationPct > epsilon, deviationPct }
}

/** PRD §5 "outlier flag": compares one estimate against the rest of the group
 *  (deliberately excludes itself, so a participant is never compared to a range
 *  that already includes their own submission). Fires if the estimate's range
 *  doesn't overlap the others' range at all, or its Likely value sits far from
 *  the others' median relative to their spread. */
export function checkOutlier(
  estimate: Estimate,
  allEstimates: Estimate[],
  thresholdPct = 0.4,
): GuardResult {
  const others = allEstimates.filter((e) => e.participantId !== estimate.participantId)
  if (others.length === 0) {
    return { fired: false }
  }

  const othersMin = Math.min(...others.map((e) => e.best))
  const othersMax = Math.max(...others.map((e) => e.worst))
  const noOverlap = estimate.worst < othersMin || estimate.best > othersMax

  const othersSpread = othersMax - othersMin
  if (othersSpread <= 0) {
    return { fired: noOverlap }
  }

  const othersMedianLikely = median(others.map((e) => e.likely))
  const deviationPct = Math.abs(estimate.likely - othersMedianLikely) / othersSpread
  return { fired: noOverlap || deviationPct > thresholdPct, deviationPct }
}

/** PRD §5 "uncertainty range" nudge: fires when the entered range (worst/best) is
 *  narrower than the guidance ratio (highMult/lowMult) for the selected cone-of-
 *  uncertainty phase — i.e. the declared range is suspiciously tight for how early/
 *  uncertain the item is. Anchored to Best Case, matching the guidance ceiling shown
 *  on the range bar (guidanceHigh = bestCase * highMult/lowMult). Meets-or-exceeds
 *  guidance does not fire — that case gets a calm confirmation instead, not a nudge. */
export function checkUncertaintyRange(
  { best, worst }: ValidEstimateValues,
  level: UncertaintyLevel,
): GuardResult {
  const { lowMult, highMult } = UNCERTAINTY_GUIDANCE[level]
  const guidanceRatio = highMult / lowMult
  const actualRatio = worst / best
  return {
    fired: actualRatio < guidanceRatio,
    deviationPct: 1 - actualRatio / guidanceRatio,
  }
}

/** The cone-of-uncertainty guidance for an entered range (PRD §5), in one
 *  place so every consumer applies the same rule: the guidance ceiling
 *  (`guidanceHigh = best * highMult/lowMult`), whether the entered worst case
 *  already `covered`s it, and the `guard` nudge from `checkUncertaintyRange`. */
export function uncertaintyGuidance(
  values: ValidEstimateValues,
  level: UncertaintyLevel,
): UncertaintyGuidance {
  const { lowMult, highMult } = UNCERTAINTY_GUIDANCE[level]
  const guidanceHigh = values.best * (highMult / lowMult)
  return {
    guidanceHigh,
    covered: values.worst >= guidanceHigh,
    guard: checkUncertaintyRange(values, level),
  }
}
