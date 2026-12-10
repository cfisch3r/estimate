import { dayOf } from '../../../domain/testFixtures'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router'
import {
  resetConnectionStore,
  useConnectionStore,
  useFacilitatorRoundStore,
  useParticipantRoundStore,
  useSessionStore,
} from '../../../application/testing'
import {
  itemOf,
  displayNameOf,
  sessionCodeOf,
  participantIdOf,
  itemTitleOf,
  itemIdOf,
  sessionNameOf,
} from '../../../domain/testFixtures'
import { FIRST_ROUND } from '../../../domain/roundNumber'
import { ROUTES } from '../../../shared/lib/routes'
import { useLeaveLiveSession } from './useLeaveLiveSession'
import { useLeaveWorkspace } from './useLeaveWorkspace'
import { useStartCollaborative } from './useStartCollaborative'
import { useStartSingleUser } from './useStartSingleUser'

const { connectMock, disconnectMock } = vi.hoisted(() => ({
  connectMock: vi.fn(),
  disconnectMock: vi.fn(),
}))

vi.mock('../../../application/useCases/useLiveSession', () => ({
  useLiveSession: () => ({
    link: { reopen: vi.fn(), leave: disconnectMock },
    facilitator: { open: connectMock },
    participant: { open: connectMock, sendEstimate: vi.fn() },
  }),
}))

function renderWithPath<T>(hook: () => T, initialPath: string = ROUTES.modeSelect) {
  return renderHook(() => ({ value: hook(), path: useLocation().pathname }), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <MemoryRouter initialEntries={[initialPath]}>{children}</MemoryRouter>
    ),
  })
}

function seedItems(...titles: string[]) {
  useSessionStore.setState({
    items: titles.map((title, i) => itemOf({ id: `item-${i}`, title })),
    activeItemId: null,
  })
}

beforeEach(() => {
  connectMock.mockClear()
  disconnectMock.mockClear()
  useSessionStore.setState({
    lifecycle: { status: 'new' },
    unit: 'days',
    items: [],
    activeItemId: null,
  })
  resetConnectionStore()
  useParticipantRoundStore.setState({ liveRound: null })
})

describe('useStartSingleUser', () => {
  it('selects the first pending item and opens the workspace', () => {
    seedItems('First', 'Second')
    const { result } = renderWithPath(useStartSingleUser)

    act(() => result.current.value())

    const state = useSessionStore.getState()
    expect(state.activeItemId).toBe(state.items[0]?.id)
    expect(result.current.path).toBe(ROUTES.workspace)
  })

  it('leaves nothing selected when there are no items', () => {
    const { result } = renderWithPath(useStartSingleUser)

    act(() => result.current.value())

    expect(useSessionStore.getState().activeItemId).toBeNull()
  })
})

describe('useStartCollaborative', () => {
  it('selects the first pending item, enters a live facilitator session and connects', () => {
    seedItems('First')
    const { result } = renderWithPath(useStartCollaborative)

    act(() => result.current.value())

    const code = useConnectionStore.getState().sessionCode
    expect(useConnectionStore.getState()).toMatchObject({
      mode: 'live',
      role: 'facilitator',
    })
    expect(useSessionStore.getState().activeItemId).toBe(
      useSessionStore.getState().items[0]?.id,
    )
    expect(connectMock).toHaveBeenCalledTimes(1)
    expect(connectMock).toHaveBeenCalledWith(code)
    expect(result.current.path).toBe(ROUTES.workspace)
  })
})

function seedLiveParticipant() {
  useConnectionStore.setState({
    mode: 'live',
    role: 'participant',
    sessionCode: sessionCodeOf('K7F9Q2'),
    myName: displayNameOf('Sam'),
    participantId: participantIdOf('p-1'),
    connectionStatus: 'connecting',
  })
  useSessionStore.setState({ unit: 'weeks' })
  useParticipantRoundStore.setState({
    liveRound: {
      item: { id: itemIdOf('i'), title: itemTitleOf('T'), description: '' },
      submissions: [],
      revealed: false,
      round: FIRST_ROUND,
      roster: [],
      mySubmission: null,
      finalResult: null,
    },
  })
}

describe('useLeaveLiveSession', () => {
  it('disconnects, resets connection, round and the inherited session, and returns to mode-select', () => {
    seedLiveParticipant()
    useSessionStore.setState({
      lifecycle: { status: 'joined', sessionName: sessionNameOf('Facilitator session') },
    })
    const { result } = renderWithPath(useLeaveLiveSession, ROUTES.estimate)

    act(() => result.current.value())

    expect(disconnectMock).toHaveBeenCalledTimes(1)
    expect(useConnectionStore.getState().mode).toBe('manual')
    expect(useParticipantRoundStore.getState().liveRound).toBeNull()
    expect(useSessionStore.getState()).toMatchObject({
      lifecycle: { status: 'new' },
      unit: 'days',
    })
    expect(result.current.path).toBe(ROUTES.modeSelect)
  })
})

describe('useLeaveWorkspace', () => {
  it('also clears the item list', () => {
    seedLiveParticipant()
    seedItems('Gone')
    useFacilitatorRoundStore.getState().revealRound(itemIdOf('gone'))
    const { result } = renderWithPath(useLeaveWorkspace, ROUTES.workspace)

    act(() => result.current.value.leaveWorkspace())

    expect(disconnectMock).toHaveBeenCalledTimes(1)
    expect(useConnectionStore.getState().mode).toBe('manual')
    expect(useParticipantRoundStore.getState().liveRound).toBeNull()
    expect(useFacilitatorRoundStore.getState().rounds.size).toBe(0)
    expect(useSessionStore.getState()).toMatchObject({ items: [], unit: 'days' })
    expect(result.current.path).toBe(ROUTES.modeSelect)
  })
})

describe('useLeaveWorkspace confirmation', () => {
  it('is none for an untouched session without a live session', () => {
    const { result } = renderWithPath(useLeaveWorkspace, ROUTES.workspace)

    expect(result.current.value.confirmation).toBe('none')
  })

  it('is unsaved for a session with changes no file holds', () => {
    useSessionStore.getState().startSession(dayOf(2026, 11, 12))
    useSessionStore.getState().addItem(itemTitleOf('Story'))
    const { result } = renderWithPath(useLeaveWorkspace, ROUTES.workspace)

    expect(result.current.value.confirmation).toBe('unsaved')
  })

  it('is none for a live session with no peers', () => {
    useConnectionStore.setState({ mode: 'live', peerCount: 0 })
    const { result } = renderWithPath(useLeaveWorkspace, ROUTES.workspace)

    expect(result.current.value.confirmation).toBe('none')
  })

  it('is live-peers for a live session with peers', () => {
    useConnectionStore.setState({ mode: 'live', peerCount: 2 })
    const { result } = renderWithPath(useLeaveWorkspace, ROUTES.workspace)

    expect(result.current.value.confirmation).toBe('live-peers')
  })
})
