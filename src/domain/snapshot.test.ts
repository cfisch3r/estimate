import { describe, expect, it } from 'vitest'
import {
  buildSessionSnapshot,
  sessionFieldsFromSnapshot,
  snapshotChangeKey,
} from './snapshot'
import {
  aggregateOf,
  estimateOf,
  facilitatorRoundOf,
  finalizedItemOf,
  itemOf,
  participantIdOf,
  itemIdOf,
  sessionNameOf,
  dayOf,
  roundNumberOf,
} from './testFixtures'
import { nextRoundNumber } from './roundNumber'

const base = {
  sessionName: sessionNameOf('Sprint 42'),
  unit: 'days' as const,
  participantNames: { facilitator: 'Facilitator', a: 'Ada' },
  connectedParticipantIds: new Set([participantIdOf('a')]),
  rounds: new Map(),
}

describe('buildSessionSnapshot', () => {
  it('has no current item when nothing is active', () => {
    const snapshot = buildSessionSnapshot({
      ...base,
      items: [finalizedItemOf({ id: 'done' })],
      activeItemId: null,
    })
    expect(snapshot).toMatchObject({
      currentItem: null,
      revealed: false,
      round: 0,
      submissions: [],
      sessionName: sessionNameOf('Sprint 42'),
      unit: 'days',
      finalizedItemIds: ['done'],
      finalResult: null,
    })
    expect(snapshot.roster).toEqual([
      { participantId: 'a', submitted: false, connected: true },
    ])
  })

  it('has no final result while the active item is pending', () => {
    const snapshot = buildSessionSnapshot({
      ...base,
      items: [itemOf({ id: 'x' }), finalizedItemOf({ id: 'done' })],
      activeItemId: itemIdOf('x'),
    })
    expect(snapshot.finalResult).toBeNull()
  })

  it("carries the active item's round, its values only once revealed", () => {
    const rounds = new Map([
      [
        itemIdOf('x'),
        facilitatorRoundOf({ round: roundNumberOf(2), submissions: [estimateOf('a')] }),
      ],
    ])
    const snapshot = buildSessionSnapshot({
      ...base,
      items: [itemOf({ id: 'x' })],
      activeItemId: itemIdOf('x'),
      rounds,
    })
    expect(snapshot).toMatchObject({ round: 2, revealed: false, submissions: [] })
    expect(snapshot.roster).toContainEqual({
      participantId: 'a',
      submitted: true,
      connected: true,
    })
  })
})

describe('snapshotChangeKey', () => {
  it('ignores the frozen submission values but tracks everything else', () => {
    const snapshot = buildSessionSnapshot({
      ...base,
      items: [itemOf({ id: 'x' })],
      activeItemId: itemIdOf('x'),
      rounds: new Map([
        [
          itemIdOf('x'),
          facilitatorRoundOf({ revealed: true, submissions: [estimateOf('a')] }),
        ],
      ]),
    })
    expect(snapshotChangeKey({ ...snapshot, submissions: [] })).toBe(
      snapshotChangeKey(snapshot),
    )
    expect(
      snapshotChangeKey({ ...snapshot, round: nextRoundNumber(snapshot.round) }),
    ).not.toBe(snapshotChangeKey(snapshot))
  })

  it('tracks a change of the final result alone', () => {
    const snapshot = buildSessionSnapshot({
      ...base,
      items: [itemOf({ id: 'x' })],
      activeItemId: itemIdOf('x'),
    })
    expect(
      snapshotChangeKey({ ...snapshot, finalResult: aggregateOf(2, 3, 6) }),
    ).not.toBe(snapshotChangeKey(snapshot))
  })
})

describe('sessionFieldsFromSnapshot', () => {
  const snapshot = buildSessionSnapshot({ ...base, items: [], activeItemId: null })

  it("takes the facilitator's name and unit", () => {
    expect(sessionFieldsFromSnapshot(snapshot, dayOf(2026, 12, 9))).toEqual({
      sessionName: 'Sprint 42',
      unit: 'days',
    })
  })

  it('names a session without a name after the day the snapshot arrived', () => {
    expect(
      sessionFieldsFromSnapshot({ ...snapshot, sessionName: null }, dayOf(2026, 12, 9))
        .sessionName,
    ).toBe('Session 9 Dec 2026')
  })
})
