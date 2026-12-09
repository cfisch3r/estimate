import { describe, expect, it } from 'vitest'
import {
  deriveConnectionStatus,
  facilitatorStart,
  participantAnnounceFor,
  shouldBroadcastSnapshot,
  participantJoin,
} from './connection'
import type { ConnectionStatus, SessionRole } from './types'
import { displayNameOf, sessionCodeOf, participantIdOf } from './testFixtures'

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
    expect(facilitatorStart(sessionCodeOf('K7F9Q2'))).toEqual({
      mode: 'live',
      role: 'facilitator',
      sessionCode: sessionCodeOf('K7F9Q2'),
      myName: 'Facilitator',
      participantNames: { facilitator: 'Facilitator' },
      connectionStatus: 'connecting',
      hasEverConnected: false,
      peerCount: 0,
    })
  })
})

describe('participantJoin', () => {
  it('seeds the own name against the id', () => {
    expect(
      participantJoin(
        sessionCodeOf('K7F9Q2'),
        displayNameOf('Sam'),
        participantIdOf('p-1'),
      ),
    ).toEqual({
      mode: 'live',
      role: 'participant',
      sessionCode: sessionCodeOf('K7F9Q2'),
      myName: 'Sam',
      participantId: participantIdOf('p-1'),
      participantNames: { 'p-1': 'Sam' },
      connectionStatus: 'connecting',
      hasEverConnected: false,
      peerCount: 0,
    })
  })
})

describe('shouldBroadcastSnapshot', () => {
  it('is true only for a facilitator hosting a live session', () => {
    expect(shouldBroadcastSnapshot('live', 'facilitator')).toBe(true)
  })

  it.each([
    ['manual', 'facilitator'],
    ['live', 'participant'],
  ] as const)('is false for mode %s, role %s', (mode, role) => {
    expect(shouldBroadcastSnapshot(mode, role)).toBe(false)
  })
})

describe('participantAnnounceFor', () => {
  const participant = {
    mode: 'live',
    sessionCode: sessionCodeOf('K7F9Q2'),
    role: 'participant',
    myName: displayNameOf('Sam'),
    participantId: participantIdOf('p-1'),
  } as const

  it('announces a participant under its own id and name', () => {
    expect(participantAnnounceFor(participant)).toEqual({
      participantId: participantIdOf('p-1'),
      name: 'Sam',
    })
  })

  it('announces the facilitator under the reserved facilitator id', () => {
    expect(
      participantAnnounceFor({
        ...participant,
        role: 'facilitator',
        participantId: null,
      }),
    ).toEqual({ participantId: participantIdOf('facilitator'), name: 'Sam' })
  })

  it('announces nothing outside a live session or without an id', () => {
    expect(
      participantAnnounceFor({
        mode: 'manual',
        sessionCode: null,
        myName: null,
        role: 'participant',
        participantId: participantIdOf('p-1'),
      }),
    ).toBeNull()
    expect(participantAnnounceFor({ ...participant, participantId: null })).toBeNull()
  })
})
