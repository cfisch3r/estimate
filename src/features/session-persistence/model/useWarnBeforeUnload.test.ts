import { beforeEach, describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useSessionStore } from '../../../application/testing'
import { useWarnBeforeUnload } from './useWarnBeforeUnload'
import { itemTitleOf } from '../../../domain/testFixtures'

function unload(): Event {
  const event = new Event('beforeunload', { cancelable: true })
  window.dispatchEvent(event)
  return event
}

beforeEach(() => {
  useSessionStore.setState({
    sessionName: null,
    unit: 'days',
    items: [],
    activeItemId: null,
    savedBaseline: null,
  })
})

describe('useWarnBeforeUnload', () => {
  it('lets an untouched session close without a warning', () => {
    renderHook(() => useWarnBeforeUnload())

    expect(unload().defaultPrevented).toBe(false)
  })

  it('warns while there are unsaved changes, and stops once they are gone', () => {
    useSessionStore.getState().startSession({ year: 2026, month: 11, day: 12 })
    const { unmount } = renderHook(() => useWarnBeforeUnload())

    act(() => useSessionStore.getState().addItem(itemTitleOf('Story')))
    expect(unload().defaultPrevented).toBe(true)

    act(() => useSessionStore.getState().resetSession())
    expect(unload().defaultPrevented).toBe(false)
    unmount()
  })
})
