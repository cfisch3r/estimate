import { dayOf } from '../../../domain/testFixtures'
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
    lifecycle: { status: 'new' },
    unit: 'days',
    items: [],
    activeItemId: null,
  })
})

describe('useWarnBeforeUnload', () => {
  it('lets an untouched session close without a warning', () => {
    renderHook(() => useWarnBeforeUnload())

    expect(unload().defaultPrevented).toBe(false)
  })

  it('warns while there are unsaved changes, and stops once they are gone', () => {
    useSessionStore.getState().startSession(dayOf(2026, 11, 12))
    const { unmount } = renderHook(() => useWarnBeforeUnload())

    act(() => useSessionStore.getState().addItem(itemTitleOf('Story')))
    expect(unload().defaultPrevented).toBe(true)

    act(() => useSessionStore.getState().resetSession())
    expect(unload().defaultPrevented).toBe(false)
    unmount()
  })
})
