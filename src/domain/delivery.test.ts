import { describe, expect, it } from 'vitest'
import { deliveryStateFor } from './delivery'
import { participantIdOf } from './testFixtures'

const roster = [
  { participantId: participantIdOf('me'), submitted: true, connected: true },
  { participantId: participantIdOf('you'), submitted: false, connected: true },
]

describe('deliveryStateFor', () => {
  it('is sending when there is no round or the participant is not on the roster', () => {
    expect(deliveryStateFor(undefined, participantIdOf('me'), false)).toBe('sending')
    expect(deliveryStateFor(roster, participantIdOf('ghost'), false)).toBe('sending')
  })
})
