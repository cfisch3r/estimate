import { describe, expect, it } from 'vitest'
import { savedSessionOf } from './savedSession'
import {
  hasUnsavedChangesIn,
  joinedAs,
  NEW_SESSION,
  renamed,
  savedAs,
  sessionNameIn,
  startedSession,
} from './sessionLifecycle'
import { dayOf, itemOf, loadedAs, sessionNameOf, startedAs } from './testFixtures'

const DAY = dayOf(2026, 12, 9)
const EMPTY = { unit: 'days' as const, items: [] }

describe('startedSession', () => {
  it('names a new session after the day, compared with itself as it starts', () => {
    expect(startedSession(NEW_SESSION, EMPTY, DAY)).toEqual(
      startedAs('Session 9 Dec 2026'),
    )
  })

  it("keeps a loaded session's name and baseline", () => {
    const loaded = loadedAs('Sprint 42', 'sprint-42.estimate.json')
    expect(startedSession(loaded, EMPTY, DAY)).toEqual({
      status: 'started',
      sessionName: 'Sprint 42',
      savedBaseline: loaded.savedBaseline,
    })
  })

  it('changes nothing on a started session', () => {
    const started = startedAs('Sprint 42')
    expect(startedSession(started, EMPTY, DAY)).toBe(started)
  })

  it("keeps a joined session's name", () => {
    expect(startedSession(joinedAs(sessionNameOf('Sprint 42')), EMPTY, DAY)).toEqual(
      startedAs('Sprint 42'),
    )
  })
})

describe('renamed', () => {
  it('renames a started session', () => {
    expect(renamed(startedAs('Sprint 42'), sessionNameOf('Sprint 43')).status).toBe(
      'started',
    )
    expect(
      sessionNameIn(renamed(startedAs('Sprint 42'), sessionNameOf('Sprint 43'))),
    ).toBe('Sprint 43')
  })

  it.each([NEW_SESSION, joinedAs(sessionNameOf('Sprint 42'))])(
    'leaves a session that has not started on this browser alone',
    (lifecycle) => {
      expect(renamed(lifecycle, sessionNameOf('Sprint 43'))).toBe(lifecycle)
    },
  )
})

describe('savedAs', () => {
  it('makes the save the baseline', () => {
    const saved = savedSessionOf({ sessionName: sessionNameOf('Sprint 42'), ...EMPTY })
    expect(savedAs(saved)).toEqual({
      status: 'started',
      sessionName: 'Sprint 42',
      savedBaseline: saved,
    })
  })
})

describe('sessionNameIn', () => {
  it('has no name for a new session', () => {
    expect(sessionNameIn(NEW_SESSION)).toBeNull()
  })
})

describe('hasUnsavedChangesIn', () => {
  it('counts a change to a started session', () => {
    const holdings = { unit: 'days' as const, items: [itemOf({ title: 'Story' })] }
    expect(hasUnsavedChangesIn(startedAs('Sprint 42'), holdings)).toBe(true)
    expect(hasUnsavedChangesIn(startedAs('Sprint 42'), EMPTY)).toBe(false)
  })

  it.each([
    NEW_SESSION,
    loadedAs('Sprint 42', 'sprint-42.estimate.json'),
    joinedAs(sessionNameOf('Sprint 42')),
  ])('never counts one that has not started', (lifecycle) => {
    expect(hasUnsavedChangesIn(lifecycle, { unit: 'weeks', items: [] })).toBe(false)
  })
})
