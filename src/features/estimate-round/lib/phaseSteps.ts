import { UNCERTAINTY_LEVELS, type UncertaintyLevel } from '../../../domain/estimate'

/** Where `level` sits along the phase picker, counting from 0. */
export function phaseStepOf(level: UncertaintyLevel): number {
  return UNCERTAINTY_LEVELS.indexOf(level)
}

/** The phase at `step` along the picker, or null past either end. */
export function levelAtStep(step: number): UncertaintyLevel | null {
  return UNCERTAINTY_LEVELS[step] ?? null
}
