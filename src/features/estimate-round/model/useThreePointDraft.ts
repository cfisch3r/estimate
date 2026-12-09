import { useState } from 'react'
import {
  checkSymmetricRange,
  computeCI90,
  DEFAULT_UNCERTAINTY_LEVEL,
  uncertaintyGuidance,
  validateEstimateValues,
  type EstimateField,
  type EstimateValues,
  type EstimationUnit,
  type GuardResult,
  type UncertaintyGuidance,
  type UncertaintyLevel,
  type ValidEstimateValues,
} from '../../../domain/estimate'
import {
  describeEstimateIssue,
  describePartialOrdering,
  type EstimateIssue,
} from '../lib/describeEstimateIssue'
import { useSettledIssue } from './useSettledIssue'

/** What a full, valid entry adds: its values, its 90% value and the guards
 *  that only mean something for a valid range. */
export type DraftEntry =
  | { valid: false }
  | {
      valid: true
      values: ValidEstimateValues
      ci90: number
      symmetricGuard: GuardResult
      guidance: UncertaintyGuidance
    }

export interface ThreePointDraft {
  /** The raw text of each input. */
  values: Record<EstimateField, string>
  setField: (field: EstimateField, value: string) => void
  bestNum: number
  likelyNum: number
  worstNum: number
  /** What is wrong with the entry so far — a rejected full entry, or a descending
   *  pair in a partly filled one — once it has settled (see `useSettledIssue`), or
   *  null. `valid` is not delayed. */
  issue: EstimateIssue | null
  /** Show the current problem now instead of waiting for the entry to settle. */
  flushIssue: () => void
  entry: DraftEntry
  level: UncertaintyLevel
  setLevel: (level: UncertaintyLevel) => void
}

/** The raw best / likely / worst entry state plus everything derived from it —
 *  `createEstimate` preview validation, the symmetric-range guard and the
 *  cone-of-uncertainty phase guidance. Shared by the facilitator's Workspace and
 *  the participant's estimate view, the two places a person types their own
 *  three-point estimate. */
export function useThreePointDraft(
  initial: EstimateValues | null,
  unit: EstimationUnit,
): ThreePointDraft {
  const [values, setValues] = useState<Record<EstimateField, string>>({
    best: initial ? String(initial.best) : '',
    likely: initial ? String(initial.likely) : '',
    worst: initial ? String(initial.worst) : '',
  })
  const { best, likely, worst } = values
  const setField = (field: EstimateField, value: string) =>
    setValues((current) => ({ ...current, [field]: value }))

  const allFilled = best !== '' && likely !== '' && worst !== ''
  const bestNum = Number(best)
  const likelyNum = Number(likely)
  const worstNum = Number(worst)

  const validation = allFilled
    ? validateEstimateValues(bestNum, likelyNum, worstNum)
    : null
  const currentIssue =
    validation && !validation.ok
      ? describeEstimateIssue(
          validation.error,
          { best: bestNum, likely: likelyNum, worst: worstNum },
          unit,
        )
      : describePartialOrdering(
          {
            best: best === '' ? null : bestNum,
            likely: likely === '' ? null : likelyNum,
            worst: worst === '' ? null : worstNum,
          },
          unit,
        )

  const { issue, flush: flushIssue } = useSettledIssue(currentIssue)

  // The cone-of-uncertainty phase this person selected for their own view (PRD
  // §5). Only the selection lives here; what the phase means for an entered
  // range is `uncertaintyGuidance`.
  const [level, setLevel] = useState(DEFAULT_UNCERTAINTY_LEVEL)
  const entry: DraftEntry = validation?.ok
    ? entryOf(validation.value, level)
    : { valid: false }

  return {
    values,
    setField,
    bestNum,
    likelyNum,
    worstNum,
    issue,
    flushIssue,
    entry,
    level,
    setLevel,
  }
}

function entryOf(values: ValidEstimateValues, level: UncertaintyLevel): DraftEntry {
  return {
    valid: true,
    values,
    ci90: computeCI90(values.likely, values.best, values.worst),
    symmetricGuard: checkSymmetricRange(values),
    guidance: uncertaintyGuidance(values, level),
  }
}
