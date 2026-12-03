import { describe, expect, it } from 'vitest'
import { leaveConfirmation } from './leaving'

// The rule is specified in specs/live-session/domain/leaving.feature; these
// rows pin each answer at the function itself.
describe('leaveConfirmation', () => {
  it.each([
    [0, false, 'none'],
    [0, true, 'unsaved'],
    [2, false, 'live-peers'],
    [2, true, 'unsaved-and-live-peers'],
  ] as const)('with %i peers and unsaved=%s asks %s', (peers, unsaved, expected) => {
    expect(leaveConfirmation(peers, unsaved)).toBe(expected)
  })
})
