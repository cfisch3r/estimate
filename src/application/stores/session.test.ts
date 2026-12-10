import { loadedAs, startedAs } from '../../domain/testFixtures'
import { dayOf } from '../../domain/testFixtures'
import { savedSessionOf } from '../../domain/savedSession'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  aggregateEstimates,
  createEstimate,
  estimateErrorText,
} from '../../domain/estimate'
import { useSessionStore } from './session'
import {
  aggregateOf,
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

describe('setFinalResult', () => {
  it("records, then clears, only the targeted item's result", () => {
    const { addItem } = useSessionStore.getState()
    addItem(itemTitleOf('A'))
    addItem(itemTitleOf('B'))
    const [first] = useSessionStore.getState().items
    const result = aggregateOf(2, 5, 8)

    useSessionStore.getState().setFinalResult(first!.id, result)
    expect(useSessionStore.getState().items.map((item) => item.finalResult)).toEqual([
      result,
      null,
    ])

    useSessionStore.getState().setFinalResult(first!.id, null)
    expect(useSessionStore.getState().items[0]!.finalResult).toBeNull()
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
    useSessionStore
      .getState()
      .setFinalResult(first!.id, aggregateEstimates([estimate.value]))

    useSessionStore.getState().startSession(dayOf(2026, 12, 9))

    expect(useSessionStore.getState().activeItemId).toBe(second!.id)
  })

  it('marks the session started', () => {
    useSessionStore.getState().startSession(dayOf(2026, 12, 9))
    expect(useSessionStore.getState().lifecycle.status).toBe('started')
  })

  it('clears the selection when there are no items', () => {
    useSessionStore.getState().selectItem(itemIdOf('stale'))
    useSessionStore.getState().startSession(dayOf(2026, 12, 9))
    expect(useSessionStore.getState().activeItemId).toBeNull()
  })

  it('names a new session after the day and counts that as nothing to lose', () => {
    useSessionStore.getState().startSession(dayOf(2026, 12, 9))
    expect(useSessionStore.getState().lifecycle).toEqual(startedAs('Session 9 Dec 2026'))
  })

  it('keeps the name and baseline of a loaded session', () => {
    const loaded = loadedAs('Sprint 42', 'sprint-42.estimate.json')
    useSessionStore.setState({ lifecycle: loaded })
    useSessionStore.getState().startSession(dayOf(2026, 12, 9))
    expect(useSessionStore.getState().lifecycle).toEqual({
      status: 'started',
      sessionName: 'Sprint 42',
      savedBaseline: loaded.savedBaseline,
    })
  })
})

describe('setSessionName and adoptSessionName', () => {
  it('renames only a started session', () => {
    useSessionStore.getState().setSessionName(sessionNameOf('Sprint 43'))
    expect(useSessionStore.getState().lifecycle).toEqual({ status: 'new' })

    useSessionStore.setState({ lifecycle: startedAs('Sprint 42') })
    useSessionStore.getState().setSessionName(sessionNameOf('Sprint 43'))
    expect(useSessionStore.getState().lifecycle).toMatchObject({
      status: 'started',
      sessionName: 'Sprint 43',
    })
  })

  it("takes the facilitator's name as a participant", () => {
    useSessionStore.getState().adoptSessionName(sessionNameOf('Sprint 42'))
    expect(useSessionStore.getState().lifecycle).toEqual({
      status: 'joined',
      sessionName: 'Sprint 42',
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
      lifecycle: { status: 'new' },
      unit: 'days',
      activeItemId: null,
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
