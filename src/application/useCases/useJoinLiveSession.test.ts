import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement, type ReactNode } from 'react'
import { renderHook } from '@testing-library/react'
import { ParticipantIdentityContext } from '../ports/participantIdentityContext'
import { useConnectionStore, useRoundStore } from '../stores'
import { useJoinLiveSession } from './useJoinLiveSession'
import { displayNameOf } from '../../domain/testFixtures'

const { openMock } = vi.hoisted(() => ({ openMock: vi.fn() }))

vi.mock('./useLiveSession', () => ({
  useLiveSession: () => ({ participant: { open: openMock } }),
}))

const getIdMock = vi.fn(() => 'p-1')

function wrapper({ children }: { children: ReactNode }) {
  return createElement(
    ParticipantIdentityContext.Provider,
    { value: { getOrCreateParticipantId: getIdMock } },
    children,
  )
}

function resetStore() {
  useConnectionStore.setState({ mode: 'manual', sessionId: null })
  useRoundStore.setState({
    liveRound: {
      item: { id: 'stale-item', title: 'Stale', description: '' },
      submissions: [],
      revealed: false,
      round: 0,
      roster: [],
      mySubmission: null,
      finalResult: null,
    },
  })
}

beforeEach(() => {
  openMock.mockClear()
  getIdMock.mockClear()
  resetStore()
})

describe('useJoinLiveSession', () => {
  it('joins and clears the stale round view on a valid code and name', () => {
    const { result } = renderHook(() => useJoinLiveSession(), { wrapper })

    result.current('K7F9Q2', displayNameOf('Sam'))

    expect(useConnectionStore.getState().sessionId).toBe('K7F9Q2')
    expect(useRoundStore.getState().liveRound).toBeNull()
    expect(openMock).toHaveBeenCalledTimes(1)
    expect(openMock).toHaveBeenCalledWith('K7F9Q2')
  })

  it('records the id the identity port returns', () => {
    const { result } = renderHook(() => useJoinLiveSession(), { wrapper })

    result.current('K7F9Q2', displayNameOf('Sam'))

    expect(useConnectionStore.getState().participantId).toBe('p-1')
    expect(getIdMock).toHaveBeenCalledTimes(1)
  })

  it('normalises the code before joining and connecting', () => {
    const { result } = renderHook(() => useJoinLiveSession(), { wrapper })

    result.current('  k7f9q2 ', displayNameOf('Sam'))

    expect(useConnectionStore.getState().sessionId).toBe('K7F9Q2')
    expect(openMock).toHaveBeenCalledWith('K7F9Q2')
  })

  it('does not clear the round view when the join is a no-op (blank code)', () => {
    const { result } = renderHook(() => useJoinLiveSession(), { wrapper })

    result.current('   ', displayNameOf('Sam'))

    expect(useConnectionStore.getState().mode).toBe('manual')
    expect(useRoundStore.getState().liveRound).not.toBeNull()
    expect(openMock).not.toHaveBeenCalled()
  })
})
