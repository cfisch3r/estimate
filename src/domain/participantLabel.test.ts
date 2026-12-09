import { describe, expect, it } from 'vitest'
import { announcedName, participantLabels, teammateLabel } from './participantLabel'
import { participantIdOf, participantNamesOf } from './testFixtures'

describe('announcedName', () => {
  it('returns the announced name for a known participant', () => {
    expect(announcedName(participantNamesOf({ p1: 'Sam' }), participantIdOf('p1'))).toBe(
      'Sam',
    )
  })

  it('returns undefined for an unknown participant', () => {
    expect(
      announcedName(participantNamesOf({ p1: 'Sam' }), participantIdOf('p2')),
    ).toBeUndefined()
  })

  it('ignores ids that collide with Object.prototype keys', () => {
    expect(announcedName({}, participantIdOf('toString'))).toBeUndefined()
    expect(announcedName({}, participantIdOf('constructor'))).toBeUndefined()
  })
})

describe('teammateLabel', () => {
  it('numbers the fallback label', () => {
    expect(teammateLabel(2)).toBe('Teammate 2')
  })
})

describe('participantLabels', () => {
  it('numbers every id when there is no self', () => {
    expect(participantLabels([participantIdOf('x')], {})).toEqual(['Teammate 1'])
  })
})
