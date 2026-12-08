import { describe, expect, it } from 'vitest'
import {
  canJoin,
  deriveConnectionStatus,
  facilitatorStart,
  participantAnnounceFor,
  shouldBroadcastSnapshot,
  participantJoin,
} from './connection'
import type { ConnectionStatus, SessionRole } from './types'
import { displayNameOf } from './testFixtures'

const STATUSES: ConnectionStatus[] = ['connecting', 'connected', 'disconnected']

describe('deriveConnectionStatus', () => {
  it.each(STATUSES.filter((s) => s !== 'connected'))(
    'passes a participant %s status through unchanged',
    (status) => {
      expect(deriveConnectionStatus('participant', status, false)).toBe(status)
      expect(deriveConnectionStatus('participant', status, true)).toBe(status)
    },
  )

  it.each(STATUSES)('passes a facilitator %s status through unchanged', (status) => {
    const role: SessionRole = 'facilitator'
    expect(deriveConnectionStatus(role, status, false)).toBe(status)
    expect(deriveConnectionStatus(role, status, true)).toBe(status)
  })
})

describe('facilitatorStart', () => {
  it('enters a live facilitator session that is still connecting', () => {
    expect(facilitatorStart('K7F9Q2')).toEqual({
      mode: 'live',
      role: 'facilitator',
      sessionId: 'K7F9Q2',
      myName: 'Facilitator',
      participantNames: { facilitator: 'Facilitator' },
      connectionStatus: 'connecting',
      hasEverConnected: false,
      peerCount: 0,
    })
  })
})

describe('participantJoin', () => {
  it('normalises the code, trims the name and seeds the own name against the id', () => {
    expect(participantJoin(' k7f9q2 ', '  Sam  ', 'p-1')).toEqual({
      mode: 'live',
      role: 'participant',
      sessionId: 'K7F9Q2',
      myName: 'Sam',
      participantId: 'p-1',
      participantNames: { 'p-1': 'Sam' },
      connectionStatus: 'connecting',
      hasEverConnected: false,
      peerCount: 0,
    })
  })

  it('joins nothing without a code or a name', () => {
    expect(participantJoin('  ', 'Sam', 'p-1')).toBeNull()
    expect(participantJoin('K7F9Q2', '  ', 'p-1')).toBeNull()
  })
})

describe('canJoin', () => {
  it('needs both a code and a name', () => {
    expect(canJoin('K7F9Q2', 'Sam')).toBe(true)
    expect(canJoin('  ', 'Sam')).toBe(false)
    expect(canJoin('K7F9Q2', '  ')).toBe(false)
  })
})

describe('shouldBroadcastSnapshot', () => {
  it('is true only for a facilitator hosting a live session with a code', () => {
    expect(shouldBroadcastSnapshot('live', 'facilitator', 'K7F9Q2')).toBe(true)
  })

  it.each([
    ['manual', 'facilitator', 'K7F9Q2'],
    ['live', 'participant', 'K7F9Q2'],
    ['live', 'facilitator', null],
    ['live', 'facilitator', ''],
  ] as const)('is false for mode %s, role %s, code %j', (mode, role, sessionId) => {
    expect(shouldBroadcastSnapshot(mode, role, sessionId)).toBe(false)
  })
})

describe('participantAnnounceFor', () => {
  const participant = {
    mode: 'live',
    role: 'participant',
    myName: displayNameOf('Sam'),
    participantId: 'p-1',
  } as const

  it('announces a participant under its own id and name', () => {
    expect(participantAnnounceFor(participant)).toEqual({
      participantId: 'p-1',
      name: 'Sam',
    })
  })

  it('announces the facilitator under the reserved facilitator id', () => {
    expect(
      participantAnnounceFor({ ...participant, role: 'facilitator', participantId: '' }),
    ).toEqual({ participantId: 'facilitator', name: 'Sam' })
  })

  it('announces nothing outside a live session, without a name, or without an id', () => {
    expect(participantAnnounceFor({ ...participant, mode: 'manual' })).toBeNull()
    expect(participantAnnounceFor({ ...participant, myName: null })).toBeNull()
    expect(participantAnnounceFor({ ...participant, participantId: '' })).toBeNull()
  })
})
