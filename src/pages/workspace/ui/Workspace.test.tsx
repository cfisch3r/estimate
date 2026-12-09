import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { Workspace } from './Workspace'
import { createEstimate, type Estimate } from '../../../domain/estimate'
import {
  useConnectionStore,
  useFacilitatorRoundStore,
  useSessionStore,
} from '../../../application/testing'
import { roundFor } from '../../../domain/round'
import { ROUTES } from '../../../shared/lib/routes'
import type { FacilitatorRound, Item } from '../../../domain/types'
import {
  aggregateOf,
  sessionCodeOf,
  participantIdOf,
  participantNamesOf,
  itemTitleOf,
  itemIdOf,
  startedAs,
} from '../../../domain/testFixtures'

const { navigateMock } = vi.hoisted(() => ({ navigateMock: vi.fn() }))

vi.mock('../../../application/useCases/useLiveSession', () => ({
  useLiveSession: () => ({
    link: { reopen: vi.fn(), leave: vi.fn() },
    facilitator: { open: vi.fn() },
    participant: { open: vi.fn(), sendEstimate: vi.fn() },
  }),
}))
vi.mock('react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('react-router')>()
  return { ...actual, useNavigate: () => navigateMock }
})

function renderWorkspace() {
  return render(
    <MemoryRouter initialEntries={['/workspace']}>
      <Workspace />
    </MemoryRouter>,
  )
}

function item(overrides: Partial<Item> = {}): Item {
  return {
    id: itemIdOf('1'),
    title: itemTitleOf('Item'),
    description: '',
    notes: '',
    finalResult: null,
    ...overrides,
  }
}

function estimate(participantId: string, best = 2, likely = 4, worst = 8): Estimate {
  const result = createEstimate({
    participantId: participantIdOf(participantId),
    best,
    likely,
    worst,
  })
  if (!result.ok) throw new Error('bad fixture')
  return result.value
}

function resetStore() {
  useSessionStore.setState({
    lifecycle: { status: 'new' },
    unit: 'days',
    items: [],
    activeItemId: null,
  })
  useConnectionStore.setState({
    mode: 'manual',
    role: 'facilitator',
    sessionCode: null,
    connectionStatus: 'idle',
    peerCount: 0,
    hasEverConnected: false,
    participantNames: {},
  })
}

beforeEach(() => {
  navigateMock.mockClear()
  resetStore()
})

describe('Workspace', () => {
  it('shows the empty state until an item is added, then the estimate widget', async () => {
    const user = userEvent.setup()
    renderWorkspace()

    expect(screen.getByText('Add an item to get started')).toBeInTheDocument()

    await user.type(screen.getByPlaceholderText('Add an item'), 'Retry queue')
    await user.click(screen.getByRole('button', { name: 'Add item' }))

    expect(screen.getByRole('heading', { name: 'Retry queue' })).toBeInTheDocument()
    expect(screen.queryByText('Add an item to get started')).not.toBeInTheDocument()
  })

  it('removes an item from the sidebar', async () => {
    const user = userEvent.setup()
    useSessionStore.setState({
      items: [
        item({ id: itemIdOf('1'), title: itemTitleOf('Keep me') }),
        item({ id: itemIdOf('2'), title: itemTitleOf('Remove me') }),
      ],
      activeItemId: itemIdOf('1'),
    })
    renderWorkspace()

    const row = screen.getByText('Remove me').closest('.session-sidebar-row')!
    await user.click(row.querySelector('button[aria-label="Remove item"]')!)
    await user.click(row.querySelector('button[aria-label="Confirm delete"]')!)

    expect(screen.queryByText('Remove me')).not.toBeInTheDocument()
    expect(useSessionStore.getState().items).toHaveLength(1)
  })

  it('falls back to the next pending item when the active one is removed', async () => {
    const user = userEvent.setup()
    useSessionStore.setState({
      items: [
        item({ id: itemIdOf('1'), title: itemTitleOf('Active pending') }),
        item({ id: itemIdOf('2'), title: itemTitleOf('Other pending') }),
      ],
      activeItemId: itemIdOf('1'),
    })
    const { container } = renderWorkspace()

    const rows = container.querySelectorAll('.session-sidebar-row')
    const activeRow = Array.from(rows).find((r) =>
      r.textContent?.includes('Active pending'),
    )!
    await user.click(activeRow.querySelector('button[aria-label="Remove item"]')!)
    await user.click(activeRow.querySelector('button[aria-label="Confirm delete"]')!)

    expect(useSessionStore.getState().activeItemId).toBe('2')
    expect(screen.getByRole('heading', { name: 'Other pending' })).toBeInTheDocument()
  })

  it('distinguishes the empty, all-finalized, and nothing-selected panel states', () => {
    const finalized = aggregateOf(1, 2, 3)
    const { rerender } = renderWorkspace()
    expect(screen.getByText('Add an item to get started')).toBeInTheDocument()

    useSessionStore.setState({
      items: [
        item({ id: itemIdOf('1'), title: itemTitleOf('A'), finalResult: finalized }),
      ],
      activeItemId: null,
    })
    rerender(
      <MemoryRouter initialEntries={['/workspace']}>
        <Workspace />
      </MemoryRouter>,
    )
    expect(screen.getByText('All items finalized')).toBeInTheDocument()

    useSessionStore.setState({
      items: [item({ id: itemIdOf('1'), title: itemTitleOf('A') })],
      activeItemId: null,
    })
    rerender(
      <MemoryRouter initialEntries={['/workspace']}>
        <Workspace />
      </MemoryRouter>,
    )
    expect(screen.getByText('Select an item to estimate')).toBeInTheDocument()
  })

  it('clears the active item once the last pending item is finalized, so returning to Workspace shows the all-finalized state', async () => {
    const user = userEvent.setup()
    useSessionStore.setState({
      items: [item({ id: itemIdOf('1'), title: itemTitleOf('Only item') })],
      activeItemId: itemIdOf('1'),
    })
    renderWorkspace()

    await user.type(screen.getByLabelText(/Best case/), '2')
    await user.type(screen.getByLabelText(/Most likely/), '5')
    await user.type(screen.getByLabelText(/Worst case/), '8')
    await user.click(screen.getByRole('button', { name: 'Finalize & view summary' }))

    // Not just "navigated to summary" — the selection itself must be cleared,
    // otherwise navigating back to Workspace re-opens this now-finalized item
    // instead of showing "All items finalized".
    expect(useSessionStore.getState().activeItemId).toBeNull()
  })

  it("switches between info popovers instead of closing both when a different group's icon is clicked while one is open", async () => {
    const user = userEvent.setup()
    useSessionStore.setState({
      items: [item({ id: itemIdOf('1'), title: itemTitleOf('Only item') })],
      activeItemId: itemIdOf('1'),
    })
    renderWorkspace()

    await user.click(screen.getByRole('button', { name: 'About phase' }))
    expect(screen.getByText(/Where you are in the project lifecycle/)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'About three-point estimate' }))

    expect(
      screen.queryByText(/Where you are in the project lifecycle/),
    ).not.toBeInTheDocument()
    expect(screen.getByText(/McConnell's three-point estimation/)).toBeInTheDocument()
  })

  it('renames the active item through the click-to-edit title', async () => {
    const user = userEvent.setup()
    useSessionStore.setState({
      items: [
        item({ id: itemIdOf('1'), title: itemTitleOf('Typoo'), description: 'desc' }),
      ],
      activeItemId: itemIdOf('1'),
    })
    renderWorkspace()

    await user.click(
      within(screen.getByRole('heading', { name: 'Typoo' })).getByRole('button'),
    )
    const input = screen.getByLabelText('Item title')
    await user.clear(input)
    await user.type(input, 'Fixed title{Enter}')

    expect(useSessionStore.getState().items[0]!.title).toBe('Fixed title')
    expect(useSessionStore.getState().items[0]!.description).toBe('desc')
  })

  it('keeps the old title when a rename is left blank', async () => {
    const user = userEvent.setup()
    useSessionStore.setState({
      items: [item({ id: itemIdOf('1'), title: itemTitleOf('Keep me') })],
      activeItemId: itemIdOf('1'),
    })
    renderWorkspace()

    await user.click(
      within(screen.getByRole('heading', { name: 'Keep me' })).getByRole('button'),
    )
    const input = screen.getByLabelText('Item title')
    await user.clear(input)
    await user.type(input, '   {Enter}')

    expect(useSessionStore.getState().items[0]!.title).toBe('Keep me')
    expect(screen.getByRole('heading', { name: 'Keep me' })).toBeInTheDocument()
  })

  it('shows the live session-code strip in collaborative mode', () => {
    useConnectionStore.setState({ mode: 'live', sessionCode: sessionCodeOf('K7F9Q2') })
    renderWorkspace()

    expect(screen.getByText('K7F9Q2')).toBeInTheDocument()
    expect(screen.getByText('Waiting for participants…')).toBeInTheDocument()
  })

  it('resets the Phase Picker selection when switching to a different item (guards the existing key={activeItem.id} against a future regression)', async () => {
    const user = userEvent.setup()
    useSessionStore.setState({
      items: [
        item({ id: itemIdOf('1'), title: itemTitleOf('First') }),
        item({ id: itemIdOf('2'), title: itemTitleOf('Second') }),
      ],
      activeItemId: itemIdOf('1'),
    })
    const { rerender } = renderWorkspace()

    expect(screen.getByText('Requirements Complete')).toHaveClass(
      'phase-picker-label--active',
    )
    await user.click(screen.getByLabelText('Next phase'))
    expect(screen.getByText('UI Complete')).toHaveClass('phase-picker-label--active')

    useSessionStore.setState({ activeItemId: itemIdOf('2') })
    rerender(
      <MemoryRouter initialEntries={['/workspace']}>
        <Workspace />
      </MemoryRouter>,
    )

    expect(screen.getByRole('heading', { name: 'Second' })).toBeInTheDocument()
    expect(screen.getByText('Requirements Complete')).toHaveClass(
      'phase-picker-label--active',
    )
    expect(screen.queryByText('UI Complete')).not.toHaveClass(
      'phase-picker-label--active',
    )
  })

  it('tells "everyone left" apart from "nobody has joined yet" in the session strip', () => {
    useConnectionStore.setState({
      mode: 'live',
      sessionCode: sessionCodeOf('K7F9Q2'),
      connectionStatus: 'connecting',
      peerCount: 0,
      hasEverConnected: true,
    })
    renderWorkspace()

    expect(screen.getByText('All participants disconnected')).toBeInTheDocument()
    expect(screen.queryByText('Waiting for participants…')).not.toBeInTheDocument()
  })
})

describe('Workspace — live facilitator reveal flow', () => {
  function setupRound({
    finalResult = null,
    ...round
  }: Partial<Pick<Item, 'finalResult'> & FacilitatorRound> = {}) {
    useConnectionStore.setState({
      mode: 'live',
      role: 'facilitator',
      sessionCode: sessionCodeOf('K7F9Q2'),
      connectionStatus: 'connected',
      peerCount: 2,
      participantNames: participantNamesOf({
        facilitator: 'Facilitator',
        p1: 'Sam',
        p2: 'Alex',
      }),
    })
    useSessionStore.setState({
      lifecycle: startedAs('Sprint'),
      items: [
        item({ id: itemIdOf('i1'), title: itemTitleOf('Retry queue'), finalResult }),
      ],
      activeItemId: itemIdOf('i1'),
    })
    useFacilitatorRoundStore.setState({
      rounds: new Map([
        [itemIdOf('i1'), { round: 0, revealed: false, submissions: [], ...round }],
      ]),
    })
  }

  const storedRound = () =>
    roundFor(useFacilitatorRoundStore.getState().rounds, itemIdOf('i1'))

  it('lists participants with waiting/submitted status and gates Reveal on a submission', () => {
    setupRound({ submissions: [estimate('p1')] })
    renderWorkspace()

    expect(screen.getByText('Participants')).toBeInTheDocument()
    const sam = screen.getByText('Sam').closest('li')!
    const alex = screen.getByText('Alex').closest('li')!
    expect(sam).toHaveTextContent('Submitted')
    expect(alex).toHaveTextContent('Waiting')
    expect(screen.getByRole('button', { name: /Reveal estimates/ })).toBeEnabled()
  })

  it('announces how many participants have submitted through a status region', () => {
    setupRound({ submissions: [estimate('p1')] })
    renderWorkspace()

    const count = screen.getByText('1 of 2 submitted')
    expect(count.closest('[role="status"]')).not.toBeNull()
  })

  it('disables Reveal while no estimates have been submitted', () => {
    setupRound()
    renderWorkspace()

    expect(screen.getByRole('button', { name: 'Reveal estimates' })).toBeDisabled()
  })

  it('reveals the round: sets the flag, shows the aggregated bar and values', async () => {
    const user = userEvent.setup()
    setupRound({ submissions: [estimate('p1', 2, 4, 8), estimate('p2', 3, 5, 10)] })
    renderWorkspace()

    await user.click(screen.getByRole('button', { name: /Reveal estimates/ }))

    expect(storedRound().revealed).toBe(true)
    expect(screen.getByText('Participant estimates')).toBeInTheDocument()
    expect(screen.getByText('2d / 4d / 8d')).toBeInTheDocument()
    expect(screen.getByText('best case')).toBeInTheDocument()
  })

  it('marks a non-responder "No response" after reveal', () => {
    setupRound({ revealed: true, submissions: [estimate('p1')] })
    renderWorkspace()

    expect(screen.getByText('Alex').closest('li')!).toHaveTextContent('No response')
  })

  it('finalizes a revealed item by aggregating submissions', async () => {
    const user = userEvent.setup()
    setupRound({
      revealed: true,
      submissions: [estimate('p1', 2, 4, 8), estimate('p2', 4, 6, 12)],
    })
    renderWorkspace()

    // Only item in the list, so it's also the last one — the primary button
    // reads "…& view summary" rather than "…& next →".
    await user.click(screen.getByRole('button', { name: 'Finalize & view summary' }))

    expect(useSessionStore.getState().items[0]!.finalResult).toEqual({
      min: 2,
      expected: 5,
      max: 12,
      ci90: expect.any(Number),
    })
    expect(navigateMock).toHaveBeenCalledTimes(1)
    expect(navigateMock).toHaveBeenCalledWith('/summary')
  })

  it('retries a revealed round: clears submissions, returns to waiting', async () => {
    const user = userEvent.setup()
    setupRound({ revealed: true, submissions: [estimate('p1')] })
    renderWorkspace()

    await user.click(screen.getByRole('button', { name: 'Retry round' }))

    expect(storedRound()).toMatchObject({ revealed: false, submissions: [] })
    expect(screen.getByText('Participants')).toBeInTheDocument()
  })

  it('hides Retry and shows Update/Reopen for an already-finalized item (re-open is a separate confirm flow)', () => {
    setupRound({
      revealed: true,
      finalResult: aggregateOf(1, 2, 3),
      submissions: [estimate('p1')],
    })
    renderWorkspace()

    // Only item in the list, so it's also the last one — "…& view summary".
    expect(
      screen.getByRole('button', { name: 'Update & view summary' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reopen item' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Retry round' })).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Finalize & view summary' }),
    ).not.toBeInTheDocument()
    expect(screen.getByText(/Late submissions are ignored/)).toBeInTheDocument()
  })

  it('reopens a finalized item only after a second confirming click', async () => {
    const user = userEvent.setup()
    setupRound({
      revealed: true,
      finalResult: aggregateOf(1, 2, 3),
      submissions: [estimate('p1')],
    })
    renderWorkspace()

    await user.click(screen.getByRole('button', { name: 'Reopen item' }))
    expect(useSessionStore.getState().items[0]!.finalResult).not.toBeNull()

    await user.click(screen.getByRole('button', { name: 'Click again to reopen' }))
    expect(useSessionStore.getState().items[0]!.finalResult).toBeNull()
    expect(storedRound()).toMatchObject({ revealed: false, submissions: [] })
  })

  it('leaves the manual estimate inputs in place for single-user mode', () => {
    useConnectionStore.setState({ mode: 'manual' })
    useSessionStore.setState({
      items: [item({ id: itemIdOf('i1'), title: itemTitleOf('Solo') })],
      activeItemId: itemIdOf('i1'),
    })
    renderWorkspace()

    expect(screen.getByLabelText(/Best case/)).toBeInTheDocument()
    expect(screen.queryByText('Participants')).not.toBeInTheDocument()
  })
})

describe('Workspace — live participant redirect', () => {
  it('redirects a live participant to /estimate', () => {
    useConnectionStore.setState({
      mode: 'live',
      role: 'participant',
      sessionCode: sessionCodeOf('K7F9Q2'),
    })
    renderWorkspace()

    expect(navigateMock).toHaveBeenCalledTimes(1)
    expect(navigateMock).toHaveBeenCalledWith(ROUTES.estimate, { replace: true })
  })

  it('does not redirect a live facilitator', () => {
    useConnectionStore.setState({
      mode: 'live',
      role: 'facilitator',
      sessionCode: sessionCodeOf('K7F9Q2'),
    })
    renderWorkspace()

    expect(navigateMock).not.toHaveBeenCalled()
  })

  it('does not redirect a manual-mode user', () => {
    renderWorkspace()

    expect(navigateMock).not.toHaveBeenCalled()
  })
})
