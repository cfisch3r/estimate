import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import {
  useConnectionStore,
  useFacilitatorRoundStore,
  useSessionStore,
} from '../../../application/testing'
import { roundFor } from '../../../domain/round'
import type { FacilitatorRound, Item } from '../../../domain/types'
import {
  estimateOf,
  facilitatorRoundOf,
  itemOf,
  participantNamesOf,
} from '../../../domain/testFixtures'
import { useRevealRound } from './useRevealRound'

function currentItem(): Item {
  const item = useSessionStore.getState().items[0]
  if (!item) throw new Error('no item')
  return item
}

const currentRound = () =>
  roundFor(useFacilitatorRoundStore.getState().rounds, currentItem().id)
const seedRound = (round: FacilitatorRound) =>
  act(() =>
    useFacilitatorRoundStore.setState({ rounds: new Map([[currentItem().id, round]]) }),
  )

beforeEach(() => {
  useSessionStore.setState({
    lifecycle: { status: 'new' },
    unit: 'days',
    items: [itemOf({ id: 'story', title: 'Story' })],
    activeItemId: null,
  })
  useFacilitatorRoundStore.getState().clear()
  useConnectionStore.setState({ participantNames: participantNamesOf({ p1: 'Ada' }) })
})

describe('useRevealRound', () => {
  it('labels the roster from the announced names', () => {
    const { result } = renderHook(() => useRevealRound(currentItem()))

    expect(result.current.roster).toEqual([{ id: 'p1', label: 'Ada', submission: null }])
  })

  it("reveals and retries the given item's round", () => {
    const { result } = renderHook(() => useRevealRound(currentItem()))

    act(() => result.current.reveal())
    expect(currentRound().revealed).toBe(true)

    act(() => result.current.retry())
    expect(currentRound()).toMatchObject({ revealed: false, round: 1 })
    expect(result.current.round).toBe(1)
  })

  it('finalizes from the submissions, or reports why it cannot', () => {
    seedRound(facilitatorRoundOf({ revealed: true }))
    const { result } = renderHook(() => useRevealRound(currentItem()))
    const empty = result.current.finalize()
    expect(empty.ok).toBe(false)
    expect(empty).not.toEqual({ ok: false, error: 'Reveal the round first.' })

    seedRound(facilitatorRoundOf({ revealed: true, submissions: [estimateOf('p1')] }))
    let outcome: { ok: boolean } | undefined
    act(() => {
      outcome = result.current.finalize()
    })
    expect(outcome?.ok).toBe(true)
    expect(currentItem().finalResult).not.toBeNull()
  })

  it('moves on only once finalizing worked', () => {
    const onAdvance = vi.fn()
    const { result } = renderHook(() => useRevealRound(currentItem(), onAdvance))
    act(() => result.current.finalizeAndAdvance())
    expect(onAdvance).not.toHaveBeenCalled()

    seedRound(facilitatorRoundOf({ revealed: true, submissions: [estimateOf('p1')] }))
    act(() => result.current.finalizeAndAdvance())
    expect(onAdvance).toHaveBeenCalledTimes(1)
  })

  it('describes what the panel shows for the item', () => {
    const { result } = renderHook(() => useRevealRound(currentItem()))
    expect(result.current.view).toMatchObject({ phase: 'open' })
  })

  it('reports an unknown item when finalizing one that is gone', () => {
    const { result } = renderHook(() => useRevealRound(currentItem()))
    useSessionStore.setState({ items: [] })

    expect(result.current.finalize()).toEqual({ ok: false, error: 'Unknown item.' })
  })

  it('aggregates the submissions present at call time, not at render time', () => {
    const { result } = renderHook(() => useRevealRound(currentItem()))
    useFacilitatorRoundStore.setState({
      rounds: new Map([
        [
          currentItem().id,
          facilitatorRoundOf({
            revealed: true,
            submissions: [estimateOf('p1', 2, 4, 8)],
          }),
        ],
      ]),
    })

    expect(result.current.finalize()).toEqual({ ok: true })
    expect(currentItem().finalResult).toMatchObject({ min: 2, max: 8 })
  })
})
