import type { ItemId } from '../../domain/itemId'
import { beforeEach, describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { livePhaseOf } from '../../domain/item'
import { roundFor } from '../../domain/round'
import {
  aggregateOf,
  estimateOf,
  facilitatorRoundOf,
  itemIdOf,
  itemTitleOf,
} from '../../domain/testFixtures'
import type { FacilitatorRound } from '../../domain/types'
import { useRevealActions } from './useRevealActions'
import { useFacilitatorRoundStore, useSessionStore } from '../stores'

function item() {
  const found = useSessionStore.getState().items[0]
  if (!found) throw new Error('no item')
  return found
}

const itemId = (): ItemId => item().id
const round = () => roundFor(useFacilitatorRoundStore.getState().rounds, itemId())
const seedRound = (next: FacilitatorRound) =>
  useFacilitatorRoundStore.setState({ rounds: new Map([[itemId(), next]]) })
const phase = () =>
  livePhaseOf({ revealed: round().revealed, finalResult: item().finalResult }).phase

beforeEach(() => {
  useSessionStore.setState({
    lifecycle: { status: 'new' },
    unit: 'days',
    items: [],
    activeItemId: null,
  })
  useSessionStore.getState().addItem(itemTitleOf('Story'))
  useFacilitatorRoundStore.getState().clear()
})

describe('useRevealActions', () => {
  it('reveals the given item', () => {
    const { result } = renderHook(() => useRevealActions(itemId()))

    act(() => result.current.reveal())

    expect(round().revealed).toBe(true)
  })

  it('finalizes from the submissions present at call time', () => {
    const { result } = renderHook(() => useRevealActions(itemId()))
    seedRound(facilitatorRoundOf({ revealed: true, submissions: [estimateOf('p1')] }))

    let outcome: ReturnType<typeof result.current.finalize> | undefined
    act(() => {
      outcome = result.current.finalize()
    })

    expect(outcome).toEqual({ ok: true })
    expect(item().finalResult).not.toBeNull()
  })

  it('refuses to finalize a round that is not revealed yet', () => {
    const { result } = renderHook(() => useRevealActions(itemId()))
    seedRound(facilitatorRoundOf({ submissions: [estimateOf('p1')] }))

    expect(result.current.finalize()).toEqual({
      ok: false,
      error: 'Reveal the round first.',
    })
    expect(item().finalResult).toBeNull()
  })

  it('reports an unknown item instead of finalizing', () => {
    const { result } = renderHook(() => useRevealActions(itemIdOf('missing')))

    expect(result.current.finalize()).toEqual({ ok: false, error: 'Unknown item.' })
  })

  it('fails to finalize a revealed item with no submissions', () => {
    seedRound(facilitatorRoundOf({ revealed: true }))
    const { result } = renderHook(() => useRevealActions(itemId()))

    const outcome = result.current.finalize()
    expect(outcome.ok).toBe(false)
    expect(outcome).not.toEqual({ ok: false, error: 'Reveal the round first.' })
  })

  it("clears the item's result before starting the next round on retry", () => {
    useSessionStore.getState().setFinalResult(itemId(), aggregateOf(1, 2, 3))
    seedRound(facilitatorRoundOf({ revealed: true }))
    const seen: Array<{ round: number; finalized: boolean }> = []
    const off = useFacilitatorRoundStore.subscribe(() =>
      seen.push({ round: round().round, finalized: item().finalResult !== null }),
    )
    const { result } = renderHook(() => useRevealActions(itemId()))

    act(() => result.current.retry())
    off()

    expect(seen).toEqual([{ round: 1, finalized: false }])
  })

  // livePhaseOf reads "finalized but not revealed" as "finalized before the
  // load". These pin the invariant that makes that safe: a live round never
  // reaches that state by itself, and a reopen always leaves it.
  describe('the finalized-before-the-load invariant', () => {
    it('keeps an item finalized live in the revealed phase', () => {
      const { result } = renderHook(() => useRevealActions(itemId()))
      seedRound(facilitatorRoundOf({ submissions: [estimateOf('p1')] }))

      act(() => result.current.reveal())
      act(() => {
        result.current.finalize()
      })

      expect(item().finalResult).not.toBeNull()
      expect(phase()).toBe('revealed')
    })

    it.each([
      ['finalized live', true],
      ['finalized before the load', false],
    ])('reopens an item %s into an open round', (_label, revealed) => {
      useSessionStore.getState().setFinalResult(itemId(), aggregateOf(1, 2, 3))
      seedRound(facilitatorRoundOf({ revealed }))
      const { result } = renderHook(() => useRevealActions(itemId()))

      act(() => result.current.retry())

      expect(item().finalResult).toBeNull()
      expect(phase()).toBe('open')
    })
  })
})
