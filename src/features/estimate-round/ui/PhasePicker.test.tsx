import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axe } from 'jest-axe'
import { PhasePicker } from './PhasePicker'

describe('PhasePicker', () => {
  it('has no axe violations', async () => {
    const { container } = render(
      <PhasePicker level="requirements-complete" onChange={vi.fn()} />,
    )

    // color-contrast needs real layout/computed font metrics jsdom doesn't
    // provide; real-browser contrast coverage lives in the e2e axe pass.
    expect(
      await axe(container, { rules: { 'color-contrast': { enabled: false } } }),
    ).toHaveNoViolations()
  })

  it('highlights the active phase label for the given level', () => {
    render(<PhasePicker level="requirements-complete" onChange={vi.fn()} />)

    expect(screen.getByText('Requirements Complete')).toHaveClass(
      'phase-picker-label--active',
    )
    expect(screen.getByText('Initial Concept')).not.toHaveClass(
      'phase-picker-label--active',
    )
  })

  it("fires onChange with the clicked phase's level", async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<PhasePicker level="requirements-complete" onChange={onChange} />)

    await user.click(screen.getByLabelText('Detailed Design Complete'))

    // Call count matters as much as the arg here: the step dot sits inside the
    // drag track, so a click's pointerdown bubbling into the drag handler would
    // double-fire onChange even while still landing on the right phase.
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('detailed-design-complete')
  })

  it('steps to the next phase via the nudge-forward arrow', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<PhasePicker level="requirements-complete" onChange={onChange} />)

    await user.click(screen.getByLabelText('Next phase'))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('ui-complete')
  })

  it('steps to the previous phase via the nudge-back arrow', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<PhasePicker level="requirements-complete" onChange={onChange} />)

    await user.click(screen.getByLabelText('Previous phase'))

    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('approved-product-definition')
  })

  it('marks the nudge arrows as disabled at the first and last phase', () => {
    const { rerender } = render(
      <PhasePicker level="initial-concept" onChange={vi.fn()} />,
    )
    expect(screen.getByLabelText('Previous phase')).toHaveAttribute(
      'aria-disabled',
      'true',
    )
    expect(screen.getByLabelText('Next phase')).toHaveAttribute('aria-disabled', 'false')

    rerender(<PhasePicker level="detailed-design-complete" onChange={vi.fn()} />)
    expect(screen.getByLabelText('Previous phase')).toHaveAttribute(
      'aria-disabled',
      'false',
    )
    expect(screen.getByLabelText('Next phase')).toHaveAttribute('aria-disabled', 'true')
  })

  it('does not call onChange from a drag that outlives the component (unmount removes the stale window listeners)', () => {
    const onChange = vi.fn()
    const { container, unmount } = render(
      <PhasePicker level="requirements-complete" onChange={onChange} />,
    )
    const track = container.querySelector('.phase-picker-track')
    if (!track) {
      throw new Error('expected a .phase-picker-track element')
    }

    fireEvent.pointerDown(track, { clientX: 10 })
    unmount()
    fireEvent(window, new Event('pointerup'))

    expect(onChange).not.toHaveBeenCalled()
  })
})
