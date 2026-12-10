import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import {
  estimateOf,
  displayNameOf,
  sessionCodeOf,
  participantIdOf,
  itemIdOf,
} from '../../domain/testFixtures'
import { FIRST_ROUND } from '../../domain/roundNumber'
import { useConnectionStore } from '../stores/connection'
import { useParticipantRoundStore } from '../stores/participantRound'
import {
  emit,
  emitState,
  fakeSession,
  joinSessionMock,
  recorded,
  setFacilitator,
  setSessionState,
  setUpLiveSession,
  type LiveSessionUnderTest,
} from './liveSession.testKit'
import type { FacilitatorRole } from './facilitatorRole'
import type { ParticipantRole } from './participantRole'
let link: LiveSessionUnderTest['link']
let facilitator: FacilitatorRole
let participant: ParticipantRole

beforeEach(() => {
  ;({ link, facilitator, participant } = setUpLiveSession())
})

afterEach(() => {
  link.dispose()
  vi.useRealTimers()
})

describe('the live link', () => {
  it('mirrors later connection-state changes into the store', async () => {
    facilitator.open(sessionCodeOf('K7F9Q2'))

    emitState({ status: 'connected', peerIds: ['p1', 'p2'] })

    expect(useConnectionStore.getState().connectionStatus).toBe('connected')
    expect(useConnectionStore.getState().peerCount).toBe(2)
  })

  it('leaves the room on dispose without touching the stores', () => {
    facilitator.open(sessionCodeOf('K7F9Q2'))
    useConnectionStore.setState({ connectionStatus: 'connected', peerCount: 2 })

    link.dispose()

    expect(fakeSession.leave).toHaveBeenCalled()
    expect(useConnectionStore.getState().connectionStatus).toBe('connected')
    expect(useConnectionStore.getState().peerCount).toBe(2)
  })

  it('tears down the room and resets the store on disconnect', async () => {
    facilitator.open(sessionCodeOf('K7F9Q2'))

    link.leave()

    expect(fakeSession.leave).toHaveBeenCalled()
    expect(useConnectionStore.getState().connectionStatus).toBe('idle')
    expect(useConnectionStore.getState().peerCount).toBe(0)
  })

  it('announces the local participant on connect and applies inbound announces', async () => {
    setSessionState({
      mode: 'live',
      role: 'participant',
      participantId: participantIdOf('p-self'),
      myName: displayNameOf('Sam Rivera'),
    })

    participant.open(sessionCodeOf('K7F9Q2'))

    expect(fakeSession.sendAnnounce).toHaveBeenCalledWith({
      participantId: participantIdOf('p-self'),
      name: 'Sam Rivera',
    })

    emit('announce', { participantId: participantIdOf('p-2'), name: 'Jordan' })
    expect(useConnectionStore.getState().participantNames[participantIdOf('p-2')]).toBe(
      'Jordan',
    )
  })

  it('re-announces the local client when a peer joins', async () => {
    setSessionState({
      mode: 'live',
      role: 'facilitator',
      myName: displayNameOf('Facilitator'),
    })
    facilitator.open(sessionCodeOf('K7F9Q2'))
    fakeSession.sendAnnounce.mockClear()

    emit('peerJoin', 'peer-new')

    expect(fakeSession.sendAnnounce).toHaveBeenCalledWith({
      participantId: 'facilitator',
      name: 'Facilitator',
    })
  })

  // The leave confirmation reads only the peer count, so after leaving no late
  // link event may raise it again (src/domain/leaving.ts).
  it('keeps the peer count at 0 when a link event arrives after leaving', () => {
    setSessionState({ mode: 'live', role: 'participant' })
    participant.open(sessionCodeOf('K7F9Q2'))
    emitState({ status: 'connected', peerIds: ['p1', 'p2'] })
    link.leave()

    emitState({ status: 'connected', peerIds: ['p1', 'p2', 'p3'] })
    setFacilitator(true)

    expect(useConnectionStore.getState().peerCount).toBe(0)
    expect(useConnectionStore.getState().connectionStatus).toBe('idle')
  })

  it('stops dispatching store updates after disconnect', async () => {
    setSessionState({ mode: 'live', role: 'participant' })
    participant.open(sessionCodeOf('K7F9Q2'))
    link.leave()

    emit('facilitatorSnapshot', {
      currentItem: { id: 'x', title: 'late', description: '' },
      unit: 'days',
      revealed: false,
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    })

    expect(useParticipantRoundStore.getState().liveRound).toBeNull()
  })
})

describe('opening and reopening', () => {
  it('leaves the open session when another one opens, whichever role opens it', () => {
    setSessionState({
      mode: 'live',
      role: 'participant',
      sessionCode: sessionCodeOf('K7F9Q2'),
    })
    participant.open(sessionCodeOf('K7F9Q2'))
    fakeSession.leave.mockClear()

    setSessionState({ role: 'facilitator' })
    facilitator.open(sessionCodeOf('A1B2C3'))

    expect(fakeSession.leave).toHaveBeenCalledTimes(1)
    expect(joinSessionMock.asFacilitator).toHaveBeenCalledWith('A1B2C3')
  })

  it('reopens the last code in the role it was opened in', () => {
    setSessionState({
      mode: 'live',
      role: 'participant',
      sessionCode: sessionCodeOf('K7F9Q2'),
    })
    participant.open(sessionCodeOf('K7F9Q2'))
    joinSessionMock.asParticipant.mockClear()

    link.reopen(sessionCodeOf('K7F9Q2'))

    expect(joinSessionMock.asParticipant).toHaveBeenCalledTimes(1)
    expect(joinSessionMock.asParticipant).toHaveBeenCalledWith('K7F9Q2')
    expect(joinSessionMock.asFacilitator).not.toHaveBeenCalled()
  })

  it('reopens nothing before an open, or after leaving', () => {
    link.reopen(sessionCodeOf('K7F9Q2'))
    expect(joinSessionMock.asFacilitator).not.toHaveBeenCalled()
    expect(joinSessionMock.asParticipant).not.toHaveBeenCalled()

    setSessionState({
      mode: 'live',
      role: 'facilitator',
      sessionCode: sessionCodeOf('K7F9Q2'),
    })
    facilitator.open(sessionCodeOf('K7F9Q2'))
    link.leave()
    joinSessionMock.asFacilitator.mockClear()

    link.reopen(sessionCodeOf('K7F9Q2'))

    expect(joinSessionMock.asFacilitator).not.toHaveBeenCalled()
  })

  it("rejects a participant's estimate as disconnected once a facilitator session replaced it", async () => {
    setSessionState({
      mode: 'live',
      role: 'participant',
      sessionCode: sessionCodeOf('K7F9Q2'),
    })
    participant.open(sessionCodeOf('K7F9Q2'))
    setSessionState({ role: 'facilitator' })
    facilitator.open(sessionCodeOf('K7F9Q2'))

    await expect(
      participant.sendEstimate(itemIdOf('i1'), estimateOf('p-self'), FIRST_ROUND),
    ).rejects.toMatchObject({ kind: 'disconnected' })
    expect(fakeSession.sendEstimate).not.toHaveBeenCalled()
  })
})

describe('the connection diagnosis', () => {
  const statuses = () =>
    recorded.flatMap((event) => (event.kind === 'status' ? [event.status] : []))

  it('records the session start with the code and role', () => {
    setSessionState({
      mode: 'live',
      role: 'participant',
      sessionCode: sessionCodeOf('K7F9Q2'),
    })

    participant.open(sessionCodeOf('K7F9Q2'))

    expect(recorded).toEqual([
      { kind: 'session-start', sessionCode: 'K7F9Q2', role: 'participant' },
      { kind: 'status', status: 'connecting' },
    ])
  })

  it('records the status a participant sees, not the raw link', () => {
    setSessionState({
      mode: 'live',
      role: 'participant',
      sessionCode: sessionCodeOf('K7F9Q2'),
    })
    participant.open(sessionCodeOf('K7F9Q2'))

    emitState({ status: 'connected', peerIds: ['peer-other'] })
    emitState({ status: 'connected', peerIds: ['peer-other', 'peer-f'] })
    setFacilitator(true)

    expect(statuses()).toEqual(['connecting', 'connected'])
  })

  it('records a status only when it changes', () => {
    setSessionState({
      mode: 'live',
      role: 'facilitator',
      sessionCode: sessionCodeOf('K7F9Q2'),
    })
    facilitator.open(sessionCodeOf('K7F9Q2'))

    emitState({ status: 'connected', peerIds: ['p1'] })
    emitState({ status: 'connected', peerIds: ['p1', 'p2'] })
    emitState({ status: 'disconnected', peerIds: [] })

    expect(statuses()).toEqual(['connecting', 'connected', 'disconnected'])
  })

  it('records idle when the session is left', () => {
    setSessionState({
      mode: 'live',
      role: 'facilitator',
      sessionCode: sessionCodeOf('K7F9Q2'),
    })
    facilitator.open(sessionCodeOf('K7F9Q2'))

    link.leave()

    expect(statuses()).toEqual(['connecting', 'idle'])
  })

  it('records nothing when a session that never went live ends', () => {
    setSessionState({ mode: 'manual', role: 'facilitator' })

    link.leave()

    expect(recorded).toEqual([])
  })
})
