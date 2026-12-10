import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axe } from 'jest-axe'
import { createEstimate, estimateErrorText } from '../../../domain/estimate'
import {
  useConnectionStore,
  useFacilitatorRoundStore,
  useSessionStore,
} from '../../../application/testing'
import { roundFor } from '../../../domain/round'
import type { FacilitatorRound, Item } from '../../../domain/types'
import { LiveFacilitatorPanel } from './LiveFacilitatorPanel'
import {
  aggregateOf,
  facilitatorRoundOf,
  participantIdOf,
  participantNamesOf,
  itemTitleOf,
  itemIdOf,
} from '../../../domain/testFixtures'

const A11Y = { rules: { 'color-contrast': { enabled: false } } }

function estimate(participantId: string) {
  const result = createEstimate({
    participantId: participantIdOf(participantId),
    best: 1,
    likely: 2,
    worst: 3,
  })
  if (!result.ok) throw new Error(estimateErrorText(result.error))
  return result.value
}

function seed(patch: Partial<Pick<Item, 'id' | 'finalResult'> & FacilitatorRound>) {
  const { id = itemIdOf('i1'), finalResult = null, ...round } = patch
  const item: Item = {
    id,
    title: itemTitleOf('Story'),
    description: '',
    notes: '',
    finalResult,
  }
  useSessionStore.setState({
    lifecycle: { status: 'new' },
    unit: 'days',
    items: [item],
    activeItemId: id,
  })
  useFacilitatorRoundStore.setState({
    rounds: new Map([
      [id, facilitatorRoundOf({ submissions: [estimate('p1')], ...round })],
    ]),
  })
  useConnectionStore.setState({ participantNames: participantNamesOf({ p1: 'Ada' }) })
}

function Host({ onAdvance = () => {} }: { onAdvance?: () => void }) {
  const item = useSessionStore((s) => s.items[0]!)
  return (
    <LiveFacilitatorPanel
      item={item}
      unit="days"
      isFirst
      isLast
      onAdvance={onAdvance}
      onNavigatePrev={() => {}}
    />
  )
}

const finalResult = aggregateOf(1, 2, 3)

beforeEach(() => {
  seed({})
})

describe('LiveFacilitatorPanel', () => {
  it('has no axe violations while waiting, revealed and finalized', async () => {
    const { container } = render(<Host />)
    expect(await axe(container, A11Y)).toHaveNoViolations()

    act(() => seed({ revealed: true }))
    expect(await axe(container, A11Y)).toHaveNoViolations()

    act(() => seed({ revealed: true, finalResult }))
    expect(await axe(container, A11Y)).toHaveNoViolations()
  })

  it('announces the armed reopen prompt in a live region', async () => {
    const user = userEvent.setup()
    seed({ revealed: true, finalResult })
    render(<Host />)

    expect(screen.queryByText('Click Reopen item again to confirm.')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Reopen item' }))

    expect(screen.getByText('Click Reopen item again to confirm.')).toBeInTheDocument()
    expect(
      screen.getByText('Click Reopen item again to confirm.').closest('[role="status"]'),
    ).not.toBeNull()
  })

  it('moves focus to the participants label after a confirmed reopen', async () => {
    const user = userEvent.setup()
    seed({ revealed: true, finalResult })
    render(<Host />)

    await user.click(screen.getByRole('button', { name: 'Reopen item' }))
    await user.click(screen.getByRole('button', { name: 'Click again to reopen' }))

    expect(screen.getByText('Participants')).toHaveFocus()
  })

  it('moves focus to the participants label after Retry round too', async () => {
    const user = userEvent.setup()
    seed({ revealed: true })
    render(<Host />)

    await user.click(screen.getByRole('button', { name: 'Retry round' }))

    expect(screen.getByText('Participants')).toHaveFocus()
  })

  it('does not steal focus on first render or when the item is revealed', async () => {
    const user = userEvent.setup()
    render(<Host />)
    expect(document.body).toHaveFocus()

    await user.click(screen.getByRole('button', { name: /Reveal estimates/ }))

    expect(screen.getByText('Participant estimates')).not.toHaveFocus()
  })

  it('does not move focus when a different item takes the panel over', () => {
    render(<Host />)
    const spy = vi.spyOn(HTMLElement.prototype, 'focus')

    act(() => seed({ id: itemIdOf('i2'), revealed: true }))
    act(() => seed({ id: itemIdOf('i3'), revealed: false }))

    expect(spy).not.toHaveBeenCalled()
    spy.mockRestore()
  })

  describe('an item finalized before this session, with no round revealed', () => {
    beforeEach(() => seed({ submissions: [], finalResult }))

    it('shows the saved range instead of a reveal', () => {
      render(<Host />)
      expect(screen.getByText('Range (finalized)')).toBeInTheDocument()
      expect(screen.getByText('1d')).toBeInTheDocument()
      expect(screen.getByText('3d')).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: /Reveal estimates/ })).toBeNull()
      expect(screen.queryByRole('button', { name: /^Update/ })).toBeNull()
      expect(screen.getByText('Ada')).toBeInTheDocument()
      expect(screen.queryByText('Waiting')).toBeNull()
      expect(screen.queryByText(/submitted/)).toBeNull()
    })

    it('moves on once on the primary button', async () => {
      const onAdvance = vi.fn()
      render(<Host onAdvance={onAdvance} />)
      await userEvent.click(screen.getByRole('button', { name: 'View summary' }))
      expect(onAdvance).toHaveBeenCalledTimes(1)
    })

    it('reopens the item on a confirmed second click', async () => {
      render(<Host />)
      await userEvent.click(screen.getByRole('button', { name: 'Reopen item' }))
      await userEvent.click(screen.getByRole('button', { name: 'Click again to reopen' }))
      expect(useSessionStore.getState().items[0]!.finalResult).toBeNull()
      expect(
        roundFor(useFacilitatorRoundStore.getState().rounds, itemIdOf('i1')).round,
      ).toBe(1)
      expect(screen.getByRole('button', { name: /Reveal estimates/ })).toBeInTheDocument()
      expect(screen.getByText('Participants')).toHaveFocus()
    })

    it('has no axe violations', async () => {
      const { container } = render(<Host />)
      expect(await axe(container, A11Y)).toHaveNoViolations()
    })
  })
})
