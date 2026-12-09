import { beforeEach, describe, expect, it } from 'vitest'
import { useConnectionStore } from './connection'
import { useSessionStore } from './session'
import {
  displayNameOf,
  sessionCodeOf,
  participantIdOf,
  itemTitleOf,
} from '../../domain/testFixtures'

function resetStore() {
  localStorage.clear()
  useSessionStore.setState({
    lifecycle: { status: 'new' },
    unit: 'days',
    items: [],
    activeItemId: null,
  })
  useConnectionStore.setState({
    mode: 'manual',
    role: 'facilitator',
    sessionCode: null,
    myName: null,
    participantId: null,
    connectionStatus: 'idle',
    hasEverConnected: false,
    peerCount: 0,
    participantNames: {},
  })
}

beforeEach(resetStore)

describe('startCollaborative', () => {
  it('enters a live facilitator session with no items yet', () => {
    useConnectionStore.getState().startCollaborative(sessionCodeOf('K7F9Q2'))

    const state = useConnectionStore.getState()
    expect(state).toMatchObject({
      mode: 'live',
      role: 'facilitator',
      sessionCode: sessionCodeOf('K7F9Q2'),
      connectionStatus: 'connecting',
    })
  })

  it('leaves the item selection to the session store', () => {
    useSessionStore.getState().addItem(itemTitleOf('First item'))
    useSessionStore.getState().selectItem(null)
    useConnectionStore.getState().startCollaborative(sessionCodeOf('K7F9Q2'))

    expect(useSessionStore.getState().activeItemId).toBeNull()
  })

  it("seeds the facilitator's own display name", () => {
    useConnectionStore.getState().startCollaborative(sessionCodeOf('K7F9Q2'))
    expect(useConnectionStore.getState().participantNames).toEqual({
      facilitator: 'Facilitator',
    })
  })
})

describe('joinLiveSession', () => {
  it('enters a connecting participant session', () => {
    useConnectionStore
      .getState()
      .joinLiveSession(
        sessionCodeOf('K7F9Q2'),
        displayNameOf('Sam Rivera'),
        participantIdOf('p-1'),
      )

    expect(useConnectionStore.getState()).toMatchObject({
      mode: 'live',
      role: 'participant',
      sessionCode: sessionCodeOf('K7F9Q2'),
      myName: 'Sam Rivera',
      connectionStatus: 'connecting',
    })
  })

  it('stores the participant id it is given', () => {
    useConnectionStore
      .getState()
      .joinLiveSession(
        sessionCodeOf('K7F9Q2'),
        displayNameOf('Sam'),
        participantIdOf('p-1'),
      )
    expect(useConnectionStore.getState().participantId).toBe('p-1')
  })

  it("seeds the participant's own display name against their id", () => {
    useConnectionStore
      .getState()
      .joinLiveSession(
        sessionCodeOf('K7F9Q2'),
        displayNameOf('Sam Rivera'),
        participantIdOf('p-1'),
      )
    const { participantNames } = useConnectionStore.getState()
    expect(participantNames).toEqual({ 'p-1': 'Sam Rivera' })
  })
})

describe('leaveLiveSession', () => {
  it('resets every live field', () => {
    useConnectionStore
      .getState()
      .joinLiveSession(
        sessionCodeOf('K7F9Q2'),
        displayNameOf('Sam'),
        participantIdOf('p-1'),
      )
    useConnectionStore.getState().setConnectionStatus('connected')
    useConnectionStore.getState().setPeerCount(3)

    useConnectionStore.getState().leaveLiveSession()

    expect(useConnectionStore.getState()).toMatchObject({
      mode: 'manual',
      role: 'facilitator',
      sessionCode: null,
      myName: null,
      participantId: null,
      connectionStatus: 'idle',
      peerCount: 0,
    })
  })

  it('clears participantNames on leave', () => {
    useConnectionStore
      .getState()
      .joinLiveSession(
        sessionCodeOf('K7F9Q2'),
        displayNameOf('Sam'),
        participantIdOf('p-1'),
      )
    useConnectionStore
      .getState()
      .applyParticipantName(participantIdOf('peer-1'), displayNameOf('Jordan'))
    useConnectionStore.getState().leaveLiveSession()
    expect(useConnectionStore.getState().participantNames).toEqual({})
  })
})

describe('applyParticipantName', () => {
  it('inserts and overwrites entries without disturbing the rest of the map', () => {
    useConnectionStore
      .getState()
      .applyParticipantName(participantIdOf('a'), displayNameOf('Ada'))
    useConnectionStore
      .getState()
      .applyParticipantName(participantIdOf('b'), displayNameOf('Bo'))
    useConnectionStore
      .getState()
      .applyParticipantName(participantIdOf('a'), displayNameOf('Ada L.'))

    expect(useConnectionStore.getState().participantNames).toEqual({
      a: 'Ada L.',
      b: 'Bo',
    })
  })
})

describe('removeParticipant', () => {
  it('deletes only the named entry', () => {
    useConnectionStore
      .getState()
      .applyParticipantName(participantIdOf('a'), displayNameOf('Ada'))
    useConnectionStore
      .getState()
      .applyParticipantName(participantIdOf('b'), displayNameOf('Bo'))

    useConnectionStore.getState().removeParticipant(participantIdOf('a'))

    expect(useConnectionStore.getState().participantNames).toEqual({ b: 'Bo' })
  })

  it('is a no-op for an id that was never announced', () => {
    useConnectionStore
      .getState()
      .applyParticipantName(participantIdOf('a'), displayNameOf('Ada'))

    useConnectionStore.getState().removeParticipant(participantIdOf('never-announced'))

    expect(useConnectionStore.getState().participantNames).toEqual({ a: 'Ada' })
  })
})

describe('connection mirrors', () => {
  it('setConnectionStatus and setPeerCount update just those fields', () => {
    useConnectionStore.getState().setConnectionStatus('connected')
    useConnectionStore.getState().setPeerCount(2)
    expect(useConnectionStore.getState().connectionStatus).toBe('connected')
    expect(useConnectionStore.getState().peerCount).toBe(2)
  })
})
