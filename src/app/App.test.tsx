import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import App from './App'
import { useSessionStore, useConnectionStore } from '../application/testing'

vi.mock('../application/useCases/sessionCode', () => ({
  generateSessionCode: () => 'LIVECODE',
}))
vi.mock('./LiveSessionProvider', () => ({
  LiveSessionProvider: ({ children }: { children: ReactNode }) => children,
}))
vi.mock('../application/useCases/useLiveSession', () => ({
  useLiveSession: () => ({
    link: { reopen: vi.fn(), leave: vi.fn() },
    facilitator: { open: vi.fn() },
    participant: { open: vi.fn(), sendEstimate: vi.fn() },
  }),
}))

function resetStore() {
  // App renders its own <BrowserRouter>, which reads real browser history —
  // reset it alongside the store so a navigation in one test doesn't leak
  // into the next.
  window.history.replaceState({}, '', '/')
  useSessionStore.setState({
    sessionName: null,
    unit: 'days',
    items: [],
    activeItemId: null,
    started: false,
  })
  useConnectionStore.setState({
    mode: 'manual',
    role: 'facilitator',
    sessionCode: null,
    myName: null,
    connectionStatus: 'idle',
    hasEverConnected: false,
    peerCount: 0,
  })
}

beforeEach(resetStore)

/** Mode-select → single-user workspace, then add one item (which auto-selects,
 *  surfacing the estimate widget). */
async function startSingleUserWithItem(
  user: ReturnType<typeof userEvent.setup>,
  title: string,
) {
  await user.click(screen.getByRole('button', { name: /Start single-user mode/ }))
  await user.type(screen.getByPlaceholderText('Add an item'), title)
  await user.click(screen.getByRole('button', { name: 'Add item' }))
}

describe('Single-user end-to-end flow', () => {
  it('enters the workspace, estimates an item, finalizes it, and shows it in the summary', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: /Start single-user mode/ }))

    // empty state until an item exists
    expect(screen.getByText('Add an item to get started')).toBeInTheDocument()

    await user.type(screen.getByPlaceholderText('Add an item'), 'Migrate auth service')
    await user.click(screen.getByRole('button', { name: 'Add item' }))

    expect(
      screen.getByRole('heading', { name: 'Migrate auth service' }),
    ).toBeInTheDocument()

    await user.type(screen.getByLabelText('Best case (days)'), '2')
    await user.type(screen.getByLabelText('Most likely (days)'), '5')
    await user.type(screen.getByLabelText('Worst case (days)'), '8')

    // Only (and so also last) item in the list — the primary button folds the
    // finalize-then-advance into one action and, being the last item, goes
    // straight to the summary rather than leaving an empty workspace behind.
    await user.click(screen.getByRole('button', { name: 'Finalize & view summary' }))

    const table = screen.getByRole('table')
    const row = within(table).getByRole('row', { name: /Migrate auth service/ })
    expect(within(row).getByText('2')).toBeInTheDocument()
    expect(within(row).getByText('5')).toBeInTheDocument()
    expect(within(row).getByText('8')).toBeInTheDocument()
  })

  it('shows the ordering warning live while typing, before Finalize is clicked, and disables Finalize', async () => {
    const user = userEvent.setup()
    render(<App />)

    await startSingleUserWithItem(user, 'Only item')

    await user.type(screen.getByLabelText('Best case (days)'), '2')
    await user.type(screen.getByLabelText('Most likely (days)'), '5')
    await user.type(screen.getByLabelText('Worst case (days)'), '3')

    expect(
      await screen.findByText(
        /Most likely \(5 days\) is higher than Worst case \(3 days\)/,
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Finalize item' })).toBeDisabled()
    // still on the same item, not advanced
    expect(screen.getByRole('heading', { name: 'Only item' })).toBeInTheDocument()
  })

  it('clears the ordering warning and re-enables Finalize once the values are edited back into range', async () => {
    const user = userEvent.setup()
    render(<App />)

    await startSingleUserWithItem(user, 'Only item')

    await user.type(screen.getByLabelText('Best case (days)'), '2')
    await user.type(screen.getByLabelText('Most likely (days)'), '5')
    await user.type(screen.getByLabelText('Worst case (days)'), '3')
    expect(
      await screen.findByText(
        /Most likely \(5 days\) is higher than Worst case \(3 days\)/,
      ),
    ).toBeInTheDocument()

    await user.clear(screen.getByLabelText('Worst case (days)'))
    await user.type(screen.getByLabelText('Worst case (days)'), '15')

    expect(screen.queryByText(/is higher than/)).not.toBeInTheDocument()
    // Once valid, the button's label switches from the disabled-state
    // "Finalize item" to the finalize-and-advance label.
    expect(screen.getByRole('button', { name: 'Finalize & view summary' })).toBeEnabled()
  })

  it('keeps the estimate inputs from stepping below zero via the spinner arrows', async () => {
    const user = userEvent.setup()
    render(<App />)

    await startSingleUserWithItem(user, 'Only item')

    expect(screen.getByLabelText('Best case (days)')).toHaveAttribute('min', '0')
    expect(screen.getByLabelText('Most likely (days)')).toHaveAttribute('min', '0')
    expect(screen.getByLabelText('Worst case (days)')).toHaveAttribute('min', '0')
  })

  it('shows the symmetric-range nudge for a suspiciously even split', async () => {
    const user = userEvent.setup()
    render(<App />)

    await startSingleUserWithItem(user, 'Only item')

    await user.type(screen.getByLabelText('Best case (days)'), '2')
    await user.type(screen.getByLabelText('Most likely (days)'), '5')
    await user.type(screen.getByLabelText('Worst case (days)'), '8')

    expect(screen.getByText('Symmetric range')).toBeInTheDocument()
  })
})

describe('Mode selection routing', () => {
  it('starts a live session and surfaces the shareable code on the workspace', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(
      screen.getByRole('button', { name: /Start collaborative estimation/ }),
    )

    expect(screen.getByText('LIVECODE')).toBeInTheDocument()
    expect(screen.getByText('Waiting for participants…')).toBeInTheDocument()
    expect(screen.getByText('Live')).toBeInTheDocument()
  })

  it('sends an unknown route, such as the removed history page, to mode selection', () => {
    window.history.replaceState({}, '', '/history')
    render(<App />)
    expect(
      screen.getByRole('button', { name: /Start single-user mode/ }),
    ).toBeInTheDocument()
    expect(window.location.pathname).toBe('/')
  })

  it('navigates to the join screen and back to mode selection', async () => {
    const user = userEvent.setup()
    render(<App />)

    await user.click(screen.getByRole('button', { name: /Join a collaborative session/ }))
    expect(
      screen.getByRole('heading', { name: 'Join a live session' }),
    ).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '← Back' }))
    expect(
      screen.getByRole('button', { name: /Start single-user mode/ }),
    ).toBeInTheDocument()
  })
})

describe('The connection diagnosis', () => {
  it('opens at /diagnosis', () => {
    window.history.replaceState({}, '', '/diagnosis')
    render(<App />)
    expect(
      screen.getByRole('heading', { name: 'Connection diagnosis' }),
    ).toBeInTheDocument()
    expect(
      (screen.getByLabelText('Diagnosis report') as HTMLTextAreaElement).value,
    ).toContain('EstiMate connection diagnosis')
  })
})
