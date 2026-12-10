import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useStartCollaborativeSession } from './useStartCollaborativeSession'
import { useStartSingleUserSession } from './useStartSingleUserSession'
import {
  useConnectionStore,
  useFacilitatorRoundStore,
  useParticipantRoundStore,
  useSessionStore,
} from '../stores'
import { itemIdOf, itemTitleOf } from '../../domain/testFixtures'
import { FIRST_ROUND } from '../../domain/roundNumber'

const { openMock } = vi.hoisted(() => ({ openMock: vi.fn() }))

vi.mock('./useLiveSession', () => ({
  useLiveSession: () => ({ facilitator: { open: openMock } }),
}))

beforeEach(() => {
  openMock.mockClear()
  useSessionStore.setState({
    lifecycle: { status: 'new' },
    unit: 'days',
    items: [],
    activeItemId: null,
  })
  useConnectionStore.getState().leaveLiveSession()
  useSessionStore.getState().addItem(itemTitleOf('First'))
  useSessionStore.getState().addItem(itemTitleOf('Second'))
  useSessionStore.getState().selectItem(null)
})

describe('useStartSingleUserSession', () => {
  it('selects the first pending item', () => {
    const { result } = renderHook(() => useStartSingleUserSession())

    act(() => result.current())

    const state = useSessionStore.getState()
    expect(state.activeItemId).toBe(state.items[0]?.id)
  })
})

describe('useStartCollaborativeSession', () => {
  it('selects the first item, starts a facilitator session and connects with its code', () => {
    const { result } = renderHook(() => useStartCollaborativeSession())

    act(() => result.current())

    const { mode, role, sessionCode } = useConnectionStore.getState()
    expect(mode).toBe('live')
    expect(role).toBe('facilitator')
    expect(sessionCode).toMatch(/^[0-9A-Z]{6}$/)
    expect(useSessionStore.getState().activeItemId).toBe(
      useSessionStore.getState().items[0]?.id,
    )
    expect(openMock).toHaveBeenCalledTimes(1)
    expect(openMock).toHaveBeenCalledWith(sessionCode)
  })

  it('starts with no round from an earlier session in either round store', () => {
    useFacilitatorRoundStore.getState().revealRound(itemIdOf('stale'))
    useParticipantRoundStore.setState({
      liveRound: {
        item: { id: itemIdOf('stale'), title: itemTitleOf('Stale'), description: '' },
        submissions: [],
        revealed: false,
        round: FIRST_ROUND,
        roster: [],
        mySubmission: null,
        finalResult: null,
      },
    })
    const { result } = renderHook(() => useStartCollaborativeSession())

    act(() => result.current())

    expect(useFacilitatorRoundStore.getState().rounds.size).toBe(0)
    expect(useParticipantRoundStore.getState().liveRound).toBeNull()
  })
})
