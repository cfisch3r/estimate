import { startedAs } from '../../../domain/testFixtures'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { axe } from 'jest-axe'
import { MemoryRouter } from 'react-router'
import { SessionSummary } from './SessionSummary'
import { useSessionStore } from '../../../application/testing'
import type { Item } from '../../../domain/types'
import { aggregateOf, itemTitleOf, itemIdOf } from '../../../domain/testFixtures'

const { navigateMock } = vi.hoisted(() => ({ navigateMock: vi.fn() }))

vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router')>()
  return { ...actual, useNavigate: () => navigateMock }
})

function renderSessionSummary() {
  return render(
    <MemoryRouter initialEntries={['/summary']}>
      <SessionSummary />
    </MemoryRouter>,
  )
}

function item(id: string, title: string, finalResult: Item['finalResult'] = null): Item {
  return {
    id: itemIdOf(id),
    title: itemTitleOf(title),
    description: '',
    notes: '',
    finalResult,
    submissions: [],
    revealed: false,
    round: 0,
  }
}

const finalized = aggregateOf(2, 5, 8)

function resetStore() {
  useSessionStore.setState({
    lifecycle: startedAs('Sprint 14'),
    unit: 'days',
    items: [],
    activeItemId: null,
  })
}

beforeEach(() => {
  navigateMock.mockClear()
  resetStore()
})

describe('SessionSummary', () => {
  it('lists only finalized items with their best/likely/worst values in a table', () => {
    useSessionStore.setState({
      items: [item('1', 'Migrate auth', finalized), item('2', 'Not done yet')],
    })

    renderSessionSummary()

    const table = screen.getByRole('table')
    const row = within(table).getByRole('row', { name: /Migrate auth/ })
    expect(within(row).getByText('2')).toBeInTheDocument()
    expect(within(row).getByText('5')).toBeInTheDocument()
    expect(within(row).getByText('8')).toBeInTheDocument()
    expect(within(table).queryByText('Not done yet')).not.toBeInTheDocument()
  })

  it('shows the shared sidebar alongside the table', () => {
    useSessionStore.setState({ items: [item('1', 'Migrate auth', finalized)] })

    renderSessionSummary()

    expect(screen.getByText('Items')).toBeInTheDocument()
  })

  it('returns to the previously active item when "Back to item" is clicked', async () => {
    const user = userEvent.setup()
    useSessionStore.setState({
      items: [item('1', 'Migrate auth', finalized)],
      activeItemId: itemIdOf('1'),
    })

    renderSessionSummary()

    await user.click(screen.getByRole('button', { name: 'Back to item' }))

    expect(navigateMock).toHaveBeenCalledTimes(1)
    expect(navigateMock).toHaveBeenCalledWith('/workspace')
    expect(useSessionStore.getState().activeItemId).toBe('1')
  })

  it('leaves saving to the header, with no second Save button', () => {
    renderSessionSummary()
    expect(screen.queryByRole('button', { name: /Save session/ })).not.toBeInTheDocument()
  })

  it('has no axe violations', async () => {
    useSessionStore.setState({ items: [item('1', 'Migrate auth', finalized)] })
    const { container } = renderSessionSummary()
    expect(
      await axe(container, { rules: { 'color-contrast': { enabled: false } } }),
    ).toHaveNoViolations()
  })
})
