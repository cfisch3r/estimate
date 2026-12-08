import { describe, expect, it } from 'vitest'
import { screenAccessFor } from './screenAccess'
import type { ScreenAccessState } from './screenAccess'
import { sessionCodeOf } from './testFixtures'

describe('screenAccessFor', () => {
  const state = (overrides: Partial<ScreenAccessState> = {}): ScreenAccessState => ({
    mode: 'manual',
    role: 'facilitator',
    sessionId: null,
    hasEverConnected: false,
    started: false,
    ...overrides,
  })
  const participant = (overrides: Partial<ScreenAccessState> = {}) =>
    state({
      mode: 'live',
      role: 'participant',
      sessionId: sessionCodeOf('K7F9Q2'),
      ...overrides,
    })
  const facilitator = state({
    mode: 'live',
    sessionId: sessionCodeOf('K7F9Q2'),
    started: true,
  })

  it.each([
    // Workspace: a live participant belongs on their estimate screen.
    ['a live participant', participant(), 'workspace', 'estimate'],
    ['a live facilitator', facilitator, 'workspace', 'allow'],
    ['a single user', state(), 'workspace', 'allow'],
    ['a participant who left', state({ role: 'participant' }), 'workspace', 'allow'],
    // Estimate screen: only a participant with a joined session.
    ['a visitor with no session', state(), 'estimate', 'modeSelect'],
    ['a live facilitator', facilitator, 'estimate', 'workspace'],
    ['a joined participant', participant(), 'estimate', 'allow'],
    // Entry screens: a running session goes back to its own screen.
    [
      'a connected participant',
      participant({ hasEverConnected: true }),
      'modeSelect',
      'estimate',
    ],
    [
      'a connected participant',
      participant({ hasEverConnected: true }),
      'join',
      'estimate',
    ],
    ['a participant still joining', participant(), 'modeSelect', 'join'],
    ['a participant still joining', participant(), 'join', 'allow'],
    ['a participant who left', state({ role: 'participant' }), 'modeSelect', 'allow'],
    ['a started session', state({ started: true }), 'modeSelect', 'workspace'],
    ['a started session', state({ started: true }), 'join', 'workspace'],
    ['no session', state(), 'modeSelect', 'allow'],
    ['no session', state(), 'join', 'allow'],
  ] as const)('%s on %s -> %s', (_who, given, screen, expected) => {
    expect(screenAccessFor(given, screen)).toBe(expected)
  })
})
