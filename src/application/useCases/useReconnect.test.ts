import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useReconnect } from './useReconnect'
import { useConnectionStore } from '../stores'
import { sessionCodeOf } from '../../domain/testFixtures'

const { reopenMock } = vi.hoisted(() => ({ reopenMock: vi.fn() }))

vi.mock('./useLiveSession', () => ({
  useLiveSession: () => ({ link: { reopen: reopenMock } }),
}))

beforeEach(() => {
  reopenMock.mockClear()
})

describe('useReconnect', () => {
  it('reopens the current session, in the role it was opened in', () => {
    useConnectionStore.setState({ sessionCode: sessionCodeOf('K7F9Q2') })
    const { result } = renderHook(() => useReconnect())

    expect(result.current.canReconnect).toBe(true)
    act(() => result.current.reconnect())

    expect(reopenMock).toHaveBeenCalledTimes(1)
    expect(reopenMock).toHaveBeenCalledWith('K7F9Q2')
  })

  it('does nothing without a session to rejoin', () => {
    useConnectionStore.setState({ mode: 'manual', sessionCode: null, myName: null })
    const { result } = renderHook(() => useReconnect())

    expect(result.current.canReconnect).toBe(false)
    act(() => result.current.reconnect())

    expect(reopenMock).not.toHaveBeenCalled()
  })
})
