import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement, type ReactNode } from 'react'
import { renderHook } from '@testing-library/react'
import { ParticipantIdentityContext } from '../ports/participantIdentityContext'
import {
  useConnectionStore,
  useFacilitatorRoundStore,
  useParticipantRoundStore,
} from '../stores'
import { useJoinLiveSession } from './useJoinLiveSession'
import {
  displayNameOf,
  sessionCodeOf,
  participantIdOf,
  itemTitleOf,
  itemIdOf,
} from '../../domain/testFixtures'
import { FIRST_ROUND } from '../../domain/roundNumber'

const { openMock } = vi.hoisted(() => ({ openMock: vi.fn() }))

vi.mock('./useLiveSession', () => ({
  useLiveSession: () => ({ participant: { open: openMock } }),
}))

const getIdMock = vi.fn(() => participantIdOf('p-1'))

function wrapper({ children }: { children: ReactNode }) {
  return createElement(
    ParticipantIdentityContext.Provider,
    { value: { getOrCreateParticipantId: getIdMock } },
    children,
  )
}

function resetStore() {
  useConnectionStore.setState({ mode: 'manual', sessionCode: null })
  useParticipantRoundStore.setState({
    liveRound: {
      item: { id: itemIdOf('stale-item'), title: itemTitleOf('Stale'), description: '' },
      submissions: [],
      revealed: false,
      round: FIRST_ROUND,
      roster: [],
      mySubmission: null,
      finalResult: null,
    },
  })
  useFacilitatorRoundStore.getState().revealRound(itemIdOf('stale-item'))
}

beforeEach(() => {
  openMock.mockClear()
  getIdMock.mockClear()
  resetStore()
})

describe('useJoinLiveSession', () => {
  it('joins and clears both round stores on a valid code and name', () => {
    const { result } = renderHook(() => useJoinLiveSession(), { wrapper })

    result.current(sessionCodeOf('K7F9Q2'), displayNameOf('Sam'))

    expect(useConnectionStore.getState().sessionCode).toBe('K7F9Q2')
    expect(useParticipantRoundStore.getState().liveRound).toBeNull()
    expect(useFacilitatorRoundStore.getState().rounds.size).toBe(0)
    expect(openMock).toHaveBeenCalledTimes(1)
    expect(openMock).toHaveBeenCalledWith('K7F9Q2')
  })

  it('records the id the identity port returns', () => {
    const { result } = renderHook(() => useJoinLiveSession(), { wrapper })

    result.current(sessionCodeOf('K7F9Q2'), displayNameOf('Sam'))

    expect(useConnectionStore.getState().participantId).toBe('p-1')
    expect(getIdMock).toHaveBeenCalledTimes(1)
  })
})
