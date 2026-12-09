import { savedSessionOf } from '../../domain/savedSession'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  aggregateEstimates,
  createEstimate,
  estimateErrorText,
} from '../../domain/estimate'
import { patchItem, useSessionStore } from './session'
import {
  participantIdOf,
  itemTitleOf,
  itemIdOf,
  sessionNameOf,
} from '../../domain/testFixtures'

function resetStore() {
  useSessionStore.getState().resetSession()
}

beforeEach(resetStore)

describe('addItem', () => {
  it('appends an item with empty description and notes', () => {
    useSessionStore.getState().addItem(itemTitleOf('Migrate auth service'))
    const [item] = useSessionStore.getState().items
    expect(item).toMatchObject({
      title: itemTitleOf('Migrate auth service'),
      description: '',
      notes: '',
      finalResult: null,
    })
  })

  it('auto-selects the first item added to an empty workspace', () => {
    useSessionStore.getState().addItem(itemTitleOf('First'))
    const state = useSessionStore.getState()
    expect(state.activeItemId).toBe(state.items[0]?.id)
  })

  it('leaves the active item unchanged when adding a later item', () => {
    const { addItem } = useSessionStore.getState()
    addItem(itemTitleOf('First'))
    const firstId = useSessionStore.getState().items[0]!.id
    addItem(itemTitleOf('Second'))
    expect(useSessionStore.getState().activeItemId).toBe(firstId)
  })
})

describe('reorderItems', () => {
  it('moves an item from one index to another', () => {
    const { addItem, reorderItems } = useSessionStore.getState()
    addItem(itemTitleOf('A'))
    addItem(itemTitleOf('B'))
    addItem(itemTitleOf('C'))
    reorderItems(0, 2)
    const titles = useSessionStore.getState().items.map((i) => i.title)
    expect(titles).toEqual(['B', 'C', 'A'])
  })

  it('is a no-op for an out-of-range index', () => {
    const { addItem, reorderItems } = useSessionStore.getState()
    addItem(itemTitleOf('A'))
    reorderItems(5, 0)
    expect(useSessionStore.getState().items.map((i) => i.title)).toEqual(['A'])
  })
})

describe('setItemDescription', () => {
  it('updates only the targeted item description', () => {
    const { addItem, setItemDescription } = useSessionStore.getState()
    addItem(itemTitleOf('A'))
    addItem(itemTitleOf('B'))
    const [first, second] = useSessionStore.getState().items

    setItemDescription(first!.id, 'Runs lint + tests on every PR')

    const state = useSessionStore.getState()
    expect(state.items[0]).toMatchObject({ description: 'Runs lint + tests on every PR' })
    expect(state.items[1]).toMatchObject({ description: second!.description })
  })
})

describe('removeItem', () => {
  it('clears activeItemId if the removed item was active', () => {
    const { addItem, selectItem, removeItem } = useSessionStore.getState()
    addItem(itemTitleOf('A'))
    const id = useSessionStore.getState().items[0]!.id
    selectItem(id)
    removeItem(id)
    expect(useSessionStore.getState().activeItemId).toBeNull()
    expect(useSessionStore.getState().items).toHaveLength(0)
  })
})

describe('patchItem', () => {
  it('merges the patch into only the targeted item', () => {
    const { addItem } = useSessionStore.getState()
    addItem(itemTitleOf('A'))
    addItem(itemTitleOf('B'))
    const [first, second] = useSessionStore.getState().items

    patchItem(first!.id, { revealed: true, round: 2 })

    const state = useSessionStore.getState()
    expect(state.items[0]).toMatchObject({ revealed: true, round: 2 })
    expect(state.items[1]).toMatchObject({
      revealed: second!.revealed,
      round: second!.round,
    })
  })
})

describe('startSession', () => {
  it('selects the first item that has no final result yet', () => {
    const { addItem } = useSessionStore.getState()
    addItem(itemTitleOf('A'))
    addItem(itemTitleOf('B'))
    const [first, second] = useSessionStore.getState().items
    const estimate = createEstimate({
      participantId: participantIdOf('p'),
      best: 1,
      likely: 2,
      worst: 3,
    })
    if (!estimate.ok) throw new Error(estimateErrorText(estimate.error))
    patchItem(first!.id, { finalResult: aggregateEstimates([estimate.value]) })

    useSessionStore.getState().startSession({ year: 2026, month: 12, day: 9 })

    expect(useSessionStore.getState().activeItemId).toBe(second!.id)
  })

  it('marks the session started', () => {
    useSessionStore.getState().startSession({ year: 2026, month: 12, day: 9 })
    expect(useSessionStore.getState().started).toBe(true)
  })

  it('clears the selection when there are no items', () => {
    useSessionStore.getState().selectItem(itemIdOf('stale'))
    useSessionStore.getState().startSession({ year: 2026, month: 12, day: 9 })
    expect(useSessionStore.getState().activeItemId).toBeNull()
  })

  it('names a new session after the day and counts that as nothing to lose', () => {
    useSessionStore.getState().startSession({ year: 2026, month: 12, day: 9 })
    const { sessionName, unit, items, savedBaseline } = useSessionStore.getState()
    expect(sessionName).toBe('Session 9 Dec 2026')
    expect(savedBaseline).toEqual(
      savedSessionOf({ sessionName: sessionName!, unit, items }),
    )
  })

  it('keeps the name and baseline of a loaded session', () => {
    const loaded = savedSessionOf({
      sessionName: sessionNameOf('Sprint 42'),
      unit: 'weeks',
      items: [],
    })
    useSessionStore.getState().loadSession(loaded, 'sprint-42.estimate.json')
    useSessionStore.getState().startSession({ year: 2026, month: 12, day: 9 })
    expect(useSessionStore.getState()).toMatchObject({
      sessionName: 'Sprint 42',
      savedBaseline: loaded,
    })
  })
})

describe('resetSession', () => {
  it('returns every field to a new session, the unit included', () => {
    useSessionStore.getState().loadSession(
      savedSessionOf({
        sessionName: sessionNameOf('Loaded'),
        unit: 'weeks',
        items: [],
      }),
      'loaded.estimate.json',
    )
    useSessionStore.getState().addItem(itemTitleOf('Item A'))

    useSessionStore.getState().resetSession()

    expect(useSessionStore.getState()).toMatchObject({
      items: [],
      sessionName: null,
      unit: 'days',
      activeItemId: null,
      savedBaseline: null,
      loadedFrom: null,
    })
  })
})

describe('setItemTitle', () => {
  it('renames an item', () => {
    useSessionStore.getState().addItem(itemTitleOf('Old'))
    const id = useSessionStore.getState().items[0]!.id

    useSessionStore.getState().setItemTitle(id, itemTitleOf('New'))

    expect(useSessionStore.getState().items[0]?.title).toBe('New')
  })
})
