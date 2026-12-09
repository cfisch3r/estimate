import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it } from 'vitest'
import { useSessionStore } from '../../../application/testing'
import { sessionNameOf } from '../../../domain/testFixtures'
import { WorkspaceTopBar } from './WorkspaceTopBar'

function renderTopBar() {
  render(
    <MemoryRouter>
      <WorkspaceTopBar />
    </MemoryRouter>,
  )
  return screen.getByRole('textbox', { name: 'Session name' })
}

beforeEach(() => {
  useSessionStore.setState({ sessionName: sessionNameOf('Sprint 42') })
})

describe('the session name field', () => {
  it('saves a trimmed name on Enter, not while typing', async () => {
    const user = userEvent.setup()
    const field = renderTopBar()

    await user.clear(field)
    await user.type(field, '  Sprint 43 ')
    expect(useSessionStore.getState().sessionName).toBe('Sprint 42')

    await user.keyboard('{Enter}')
    expect(useSessionStore.getState().sessionName).toBe('Sprint 43')
    expect(field).toHaveValue('Sprint 43')
  })

  it('saves the name on leaving the field', async () => {
    const user = userEvent.setup()
    const field = renderTopBar()

    await user.clear(field)
    await user.type(field, 'Sprint 43')
    await user.tab()

    expect(useSessionStore.getState().sessionName).toBe('Sprint 43')
  })

  it('goes back to the last name for a blank draft', async () => {
    const user = userEvent.setup()
    const field = renderTopBar()

    await user.clear(field)
    await user.type(field, '   {Enter}')

    expect(useSessionStore.getState().sessionName).toBe('Sprint 42')
    expect(field).toHaveValue('Sprint 42')
  })

  it('drops the draft on Escape', async () => {
    const user = userEvent.setup()
    const field = renderTopBar()

    await user.type(field, ' and more{Escape}')
    await user.tab()

    expect(useSessionStore.getState().sessionName).toBe('Sprint 42')
    expect(field).toHaveValue('Sprint 42')
  })
})
