import { describe, expect, it } from 'vitest'
import { createParticipantId, participantIdsOf } from './participantId'
import { participantNamesOf } from './testFixtures'

describe('createParticipantId', () => {
  it('keeps the id exactly as given', () => {
    expect(createParticipantId(' p-1 ')).toEqual({ ok: true, value: ' p-1 ' })
  })

  it('refuses a blank id', () => {
    expect(createParticipantId('   ')).toEqual({ ok: false, error: 'blank' })
  })
})

describe('participantIdsOf', () => {
  it('lists the ids a map is keyed by', () => {
    expect(participantIdsOf(participantNamesOf({ a: 'Ada', b: 'Bo' }))).toEqual([
      'a',
      'b',
    ])
  })
})
