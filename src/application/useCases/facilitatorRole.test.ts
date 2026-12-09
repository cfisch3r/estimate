import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { createEstimate } from '../../domain/estimate'
import { useConnectionStore } from '../stores/connection'
import { useFacilitatorRoundStore } from '../stores/facilitatorRound'
import {
  emit,
  fakeSession,
  joinSessionMock,
  setSessionState,
  setUpLiveSession,
  type LiveSessionUnderTest,
} from './liveSession.testKit'
import type { FacilitatorRole } from './facilitatorRole'
import {
  displayNameOf,
  sessionCodeOf,
  participantIdOf,
  participantNamesOf,
  itemTitleOf,
  itemIdOf,
  facilitatorRoundOf,
} from '../../domain/testFixtures'
let link: LiveSessionUnderTest['link']
let facilitator: FacilitatorRole

beforeEach(() => {
  ;({ link, facilitator } = setUpLiveSession())
})

afterEach(() => {
  link.dispose()
  vi.useRealTimers()
})

describe('the facilitator role', () => {
  it('joins as the facilitator and takes no snapshot from anyone', () => {
    setSessionState({ mode: 'live', role: 'facilitator' })

    facilitator.open(sessionCodeOf('K7F9Q2'))

    expect(joinSessionMock.asFacilitator).toHaveBeenCalledTimes(1)
    expect(joinSessionMock.asFacilitator).toHaveBeenCalledWith('K7F9Q2')
    expect(joinSessionMock.asParticipant).not.toHaveBeenCalled()
    expect(fakeSession.onEstimate).toHaveBeenCalledTimes(1)
    expect(fakeSession.onSnapshotRequest).toHaveBeenCalledTimes(1)
    expect(fakeSession.onFacilitatorSnapshot).not.toHaveBeenCalled()
    expect(fakeSession.onFacilitatorChange).not.toHaveBeenCalled()
  })

  it('does not re-broadcast the snapshot on peer-join (a newcomer pulls it instead)', async () => {
    facilitator.open(sessionCodeOf('K7F9Q2'))

    setSessionState({
      mode: 'live',
      role: 'facilitator',
      sessionCode: sessionCodeOf('K7F9Q2'),
      items: [
        {
          id: itemIdOf('i1'),
          title: itemTitleOf('Retry queue'),
          description: 'backoff',
          notes: '',
          finalResult: null,
        },
      ],
      activeItemId: itemIdOf('i1'),
      unit: 'weeks',
    })
    fakeSession.sendSnapshot.mockClear()

    emit('peerJoin', 'peer-new')

    expect(fakeSession.sendSnapshot).not.toHaveBeenCalled()
  })

  it('answers a snapshot request with the current facilitator snapshot', async () => {
    facilitator.open(sessionCodeOf('K7F9Q2'))

    setSessionState({
      mode: 'live',
      role: 'facilitator',
      sessionCode: sessionCodeOf('K7F9Q2'),
      items: [
        {
          id: itemIdOf('i1'),
          title: itemTitleOf('Retry queue'),
          description: 'backoff',
          notes: '',
          finalResult: null,
        },
      ],
      activeItemId: itemIdOf('i1'),
      unit: 'weeks',
    })

    const respond = fakeSession.onSnapshotRequest.mock.calls[0]?.[0] as
      (() => { currentItem: { id: string } | null }) | undefined
    expect(respond).toBeDefined()
    expect(respond?.()).toMatchObject({
      currentItem: {
        id: 'i1',
        title: itemTitleOf('Retry queue'),
        description: 'backoff',
      },
      unit: 'weeks',
      revealed: false,
    })
  })

  it('broadcasts revealed:true plus the frozen submissions once the facilitator reveals', async () => {
    facilitator.open(sessionCodeOf('K7F9Q2'))

    const sub = createEstimate({
      participantId: participantIdOf('p1'),
      best: 2,
      likely: 4,
      worst: 8,
    })
    if (!sub.ok) throw new Error('bad fixture')

    setSessionState({
      mode: 'live',
      role: 'facilitator',
      sessionCode: sessionCodeOf('K7F9Q2'),
      items: [
        {
          id: itemIdOf('i1'),
          title: itemTitleOf('Retry queue'),
          description: 'backoff',
          notes: '',
          finalResult: null,
        },
      ],
      activeItemId: itemIdOf('i1'),
    })
    useFacilitatorRoundStore.setState({
      rounds: new Map([
        [itemIdOf('i1'), facilitatorRoundOf({ submissions: [sub.value] })],
      ]),
    })
    fakeSession.sendSnapshot.mockClear()

    useFacilitatorRoundStore.getState().revealRound(itemIdOf('i1'))

    expect(fakeSession.sendSnapshot).toHaveBeenCalledWith(
      expect.objectContaining({ revealed: true, submissions: [sub.value] }),
    )
  })

  it('prunes a participant from the roster once their peer connection leaves', async () => {
    setSessionState({
      mode: 'live',
      role: 'facilitator',
      myName: displayNameOf('Facilitator'),
    })
    facilitator.open(sessionCodeOf('K7F9Q2'))

    emit('announce', { participantId: 'p-2', name: 'Jordan' }, 'peer-2')
    expect(useConnectionStore.getState().participantNames[participantIdOf('p-2')]).toBe(
      'Jordan',
    )

    emit('peerLeave', 'peer-2')

    expect(
      useConnectionStore.getState().participantNames[participantIdOf('p-2')],
    ).toBeUndefined()
  })

  it('keeps a name backed by another live connection (two tabs, one participantId)', async () => {
    setSessionState({
      mode: 'live',
      role: 'facilitator',
      myName: displayNameOf('Facilitator'),
    })
    facilitator.open(sessionCodeOf('K7F9Q2'))

    // Two tabs in the same browser share a participantId (see the JoinSession
    // warning) — each gets its own peerId.
    emit('announce', { participantId: 'p-2', name: 'Jordan' }, 'peer-2a')
    emit('announce', { participantId: 'p-2', name: 'Jordan' }, 'peer-2b')

    emit('peerLeave', 'peer-2a')

    expect(useConnectionStore.getState().participantNames[participantIdOf('p-2')]).toBe(
      'Jordan',
    )
  })

  it('keeps the name of a participant who already submitted this round', async () => {
    const sub = createEstimate({
      participantId: participantIdOf('p-2'),
      best: 2,
      likely: 4,
      worst: 8,
    })
    if (!sub.ok) throw new Error('bad fixture')
    setSessionState({
      mode: 'live',
      role: 'facilitator',
      myName: displayNameOf('Facilitator'),
      items: [
        {
          id: itemIdOf('i1'),
          title: itemTitleOf('Retry queue'),
          description: 'backoff',
          notes: '',
          finalResult: null,
        },
      ],
      activeItemId: itemIdOf('i1'),
    })
    useFacilitatorRoundStore.setState({
      rounds: new Map([
        [itemIdOf('i1'), facilitatorRoundOf({ submissions: [sub.value] })],
      ]),
    })
    facilitator.open(sessionCodeOf('K7F9Q2'))

    emit('announce', { participantId: 'p-2', name: 'Jordan' }, 'peer-2')
    emit('peerLeave', 'peer-2')

    expect(useConnectionStore.getState().participantNames[participantIdOf('p-2')]).toBe(
      'Jordan',
    )
  })

  it('does nothing when an unannounced peer leaves', async () => {
    setSessionState({
      mode: 'live',
      role: 'facilitator',
      myName: displayNameOf('Facilitator'),
      participantNames: participantNamesOf({ p2: 'Jordan' }),
    })
    facilitator.open(sessionCodeOf('K7F9Q2'))

    emit('peerLeave', 'peer-never-announced')

    expect(useConnectionStore.getState().participantNames).toEqual({ p2: 'Jordan' })
  })
})
