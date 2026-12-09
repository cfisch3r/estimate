import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useCommittedDraft } from './useCommittedDraft'

const parse = (draft: string) =>
  draft.trim() ? { ok: true as const, value: draft.trim() } : { ok: false as const }

function setup(value = 'Sprint 42') {
  const onCommit = vi.fn()
  const hook = renderHook(
    (props: { value: string }) =>
      useCommittedDraft({ value: props.value, parse, onCommit }),
    { initialProps: { value } },
  )
  return { ...hook, onCommit }
}

describe('useCommittedDraft', () => {
  it('commits a parsed draft once', () => {
    const { result, onCommit } = setup()
    act(() => result.current.change('  Sprint 43 '))
    expect(result.current.text).toBe('  Sprint 43 ')
    act(() => result.current.commit())
    expect(onCommit).toHaveBeenCalledTimes(1)
    expect(onCommit).toHaveBeenCalledWith('Sprint 43')
    expect(result.current.editing).toBe(false)
  })

  it('goes back to the value for a refused draft', () => {
    const { result, onCommit } = setup()
    act(() => result.current.change('   '))
    act(() => result.current.commit())
    expect(onCommit).not.toHaveBeenCalled()
    expect(result.current.text).toBe('Sprint 42')
  })

  it('does not commit an unchanged value', () => {
    const { result, onCommit } = setup()
    act(() => result.current.start())
    act(() => result.current.commit())
    expect(onCommit).not.toHaveBeenCalled()
  })

  it('drops the draft on cancel', () => {
    const { result, onCommit } = setup()
    act(() => result.current.change('Sprint 43'))
    act(() => result.current.cancel())
    act(() => result.current.commit())
    expect(onCommit).not.toHaveBeenCalled()
    expect(result.current.text).toBe('Sprint 42')
  })

  it('shows a value changed elsewhere while nothing is being edited', () => {
    const { result, rerender } = setup()
    rerender({ value: 'Loaded name' })
    expect(result.current.text).toBe('Loaded name')
  })
})
