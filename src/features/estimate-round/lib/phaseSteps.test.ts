import { describe, expect, it } from 'vitest'
import { levelAtStep, phaseStepOf } from './phaseSteps'

describe('phase steps', () => {
  it('turns a level into its step and back', () => {
    expect(phaseStepOf('requirements-complete')).toBe(2)
    expect(levelAtStep(2)).toBe('requirements-complete')
  })

  it.each([-1, 5])('has no phase at step %i, past either end', (step) => {
    expect(levelAtStep(step)).toBeNull()
  })
})
