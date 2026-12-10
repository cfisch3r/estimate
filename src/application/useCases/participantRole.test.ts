import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { createEstimate } from '../../domain/estimate'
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
  flushMicrotasks,
  joinSessionMock,
  setFacilitator,
  setSessionState,
  setUpLiveSession,
  type LiveSessionUnderTest,
} from './liveSession.testKit'
import type { ParticipantRole } from './participantRole'
let link: LiveSessionUnderTest['link']
let participant: ParticipantRole

beforeEach(() => {
  ;({ link, participant } = setUpLiveSession())
})

afterEach(() => {
  link.dispose()
  vi.useRealTimers()
})

describe('the participant role', () => {
  it('does not report a participant as connected until the facilitator announces', async () => {
    setSessionState({
      mode: 'live',
      role: 'participant',
      participantId: participantIdOf('p-self'),
      myName: displayNameOf('Sam Rivera'),
    })
    participant.open(sessionCodeOf('K7F9Q2'))

    // Reaches a peer, but it isn't the facilitator yet.
    emitState({ status: 'connected', peerIds: ['peer-other'] })

    expect(useConnectionStore.getState().connectionStatus).toBe('connecting')
    expect(useConnectionStore.getState().peerCount).toBe(1)
  })

  it('flips a participant to connected once its session finds the facilitator', async () => {
    setSessionState({
      mode: 'live',
      role: 'participant',
      participantId: participantIdOf('p-self'),
      myName: displayNameOf('Sam Rivera'),
    })
    participant.open(sessionCodeOf('K7F9Q2'))

    emitState({ status: 'connected', peerIds: ['peer-fac'] })
    expect(useConnectionStore.getState().connectionStatus).toBe('connecting')

    setFacilitator(true)

    expect(useConnectionStore.getState().connectionStatus).toBe('connected')
  })

  it('drops a participant back to connecting (not disconnected) when the facilitator leaves, and pulls again when it returns', async () => {
    setSessionState({
      mode: 'live',
      role: 'participant',
      participantId: participantIdOf('p-self'),
      myName: displayNameOf('Sam Rivera'),
    })
    participant.open(sessionCodeOf('K7F9Q2'))

    emitState({ status: 'connected', peerIds: ['peer-fac', 'peer-other'] })
    setFacilitator(true)
    await flushMicrotasks()
    expect(useConnectionStore.getState().connectionStatus).toBe('connected')

    // The link is still up (peer-other), but the facilitator is gone.
    emitState({ status: 'connected', peerIds: ['peer-other'] })
    setFacilitator(false)

    expect(useConnectionStore.getState().connectionStatus).toBe('connecting')
    expect(useConnectionStore.getState().peerCount).toBe(1)

    fakeSession.requestSnapshot.mockClear()
    fakeSession.requestSnapshot.mockResolvedValue({
      currentItem: null,
      unit: 'days',
      revealed: false,
      round: 0,
      roster: [],
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    })
    setFacilitator(true)
    await flushMicrotasks()
    expect(fakeSession.requestSnapshot).toHaveBeenCalledTimes(1)
  })

  it("takes the facilitator's snapshots into the store, including reveal and Retry via later snapshots", async () => {
    setSessionState({ mode: 'live', role: 'participant' })
    participant.open(sessionCodeOf('K7F9Q2'))

    const item = { id: 'item-1', title: 'Retry queue', description: 'backoff' }
    emit('facilitatorSnapshot', {
      currentItem: item,
      unit: 'days',
      revealed: false,
      round: 0,
      roster: [{ participantId: 'p2', submitted: true, connected: true }],
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    })
    expect(useParticipantRoundStore.getState().liveRound?.item.title).toBe('Retry queue')
    expect(useParticipantRoundStore.getState().liveRound?.roster).toHaveLength(1)

    // A later snapshot carries the reveal — there's no separate one-shot event
    // any more (ADR-003, "Versioned rounds").
    emit('facilitatorSnapshot', {
      currentItem: item,
      unit: 'days',
      revealed: true,
      round: 0,
      roster: [{ participantId: 'p2', submitted: true, connected: true }],
      submissions: [{ participantId: 'p2', best: 2, likely: 4, worst: 8 }],
      finalizedItemIds: [],
      finalResult: null,
    })
    expect(useParticipantRoundStore.getState().liveRound?.revealed).toBe(true)

    // And a Retry is just a round bump on the next snapshot.
    emit('facilitatorSnapshot', {
      currentItem: item,
      unit: 'days',
      revealed: false,
      round: 1,
      roster: [],
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    })
    expect(useParticipantRoundStore.getState().liveRound?.revealed).toBe(false)
    expect(useParticipantRoundStore.getState().liveRound?.round).toBe(1)
  })

  it('joins as a participant and listens only for what a participant takes', () => {
    setSessionState({ mode: 'live', role: 'participant' })

    participant.open(sessionCodeOf('K7F9Q2'))

    expect(joinSessionMock.asParticipant).toHaveBeenCalledTimes(1)
    expect(joinSessionMock.asParticipant).toHaveBeenCalledWith('K7F9Q2')
    expect(joinSessionMock.asFacilitator).not.toHaveBeenCalled()
    expect(fakeSession.onFacilitatorSnapshot).toHaveBeenCalledTimes(1)
    expect(fakeSession.onEstimate).not.toHaveBeenCalled()
    expect(fakeSession.onSnapshotRequest).not.toHaveBeenCalled()
  })

  it("pulls the facilitator's snapshot once the participant session finds the facilitator", async () => {
    setSessionState({
      mode: 'live',
      role: 'participant',
      participantId: participantIdOf('p-self'),
      myName: displayNameOf('Sam Rivera'),
    })
    participant.open(sessionCodeOf('K7F9Q2'))

    const snapshot = {
      currentItem: { id: 'i1', title: 'Retry queue', description: 'backoff' },
      unit: 'days' as const,
      revealed: false,
      round: 0,
      roster: [
        { participantId: participantIdOf('p-self'), submitted: false, connected: true },
      ],
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    }
    fakeSession.requestSnapshot.mockResolvedValue(snapshot)

    setFacilitator(true)
    await flushMicrotasks()

    expect(fakeSession.requestSnapshot).toHaveBeenCalledTimes(1)
    expect(useParticipantRoundStore.getState().liveRound?.item.title).toBe('Retry queue')
  })

  it('rejects a participant estimate as disconnected when no session is open', async () => {
    setSessionState({
      mode: 'live',
      role: 'participant',
      participantId: participantIdOf('p-self'),
    })

    await expect(
      participant.sendEstimate(itemIdOf('i1'), estimateOf('p-self'), FIRST_ROUND),
    ).rejects.toMatchObject({ kind: 'disconnected' })
    expect(fakeSession.sendEstimate).not.toHaveBeenCalled()
  })

  it('does not pull when the facilitator leaves', async () => {
    setSessionState({
      mode: 'live',
      role: 'participant',
      participantId: participantIdOf('p-self'),
      myName: displayNameOf('Sam Rivera'),
    })
    participant.open(sessionCodeOf('K7F9Q2'))

    setFacilitator(false)
    await flushMicrotasks()

    expect(fakeSession.requestSnapshot).not.toHaveBeenCalled()
  })

  it('sends an estimate through the participant session, which targets the facilitator', async () => {
    setSessionState({
      mode: 'live',
      role: 'participant',
      participantId: participantIdOf('p-self'),
      myName: displayNameOf('Sam Rivera'),
    })
    participant.open(sessionCodeOf('K7F9Q2'))
    fakeSession.requestSnapshot.mockResolvedValue({
      currentItem: null,
      unit: 'days' as const,
      revealed: false,
      round: 0,
      roster: [],
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    })

    setFacilitator(true)
    await flushMicrotasks()

    const estimate = createEstimate({
      participantId: participantIdOf('p-self'),
      best: 1,
      likely: 2,
      worst: 3,
    })
    if (!estimate.ok) throw new Error('test fixture invalid')
    await participant
      .sendEstimate(itemIdOf('i1'), estimate.value, FIRST_ROUND)
      .catch(() => {})

    expect(fakeSession.sendEstimate).toHaveBeenCalledWith(
      'i1',
      expect.objectContaining({ participantId: 'p-self' }),
      0,
    )
  })

  it('retries a sendEstimate that times out, and delivers on the retry', async () => {
    vi.useFakeTimers()
    setSessionState({
      mode: 'live',
      role: 'participant',
      participantId: participantIdOf('p-self'),
      myName: displayNameOf('Sam Rivera'),
    })
    participant.open(sessionCodeOf('K7F9Q2'))
    fakeSession.requestSnapshot.mockResolvedValue({
      currentItem: null,
      unit: 'days' as const,
      revealed: false,
      round: 0,
      roster: [],
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    })
    setFacilitator(true)
    await flushMicrotasks()

    const timeoutError = Object.assign(new Error('timed out'), { kind: 'timeout' })
    fakeSession.sendEstimate.mockRejectedValueOnce(timeoutError).mockResolvedValueOnce()

    const estimate = createEstimate({
      participantId: participantIdOf('p-self'),
      best: 1,
      likely: 2,
      worst: 3,
    })
    if (!estimate.ok) throw new Error('test fixture invalid')

    let resolved = false
    const sendPromise = participant
      .sendEstimate(itemIdOf('i1'), estimate.value, FIRST_ROUND)
      .then(() => {
        resolved = true
      })

    await vi.advanceTimersByTimeAsync(500)
    await sendPromise

    expect(resolved).toBe(true)
    expect(fakeSession.sendEstimate).toHaveBeenCalledTimes(2)
  })

  it('stops retrying a sendEstimate once the session it started on is left', async () => {
    vi.useFakeTimers()
    setSessionState({
      mode: 'live',
      role: 'participant',
      participantId: participantIdOf('p-self'),
    })
    participant.open(sessionCodeOf('K7F9Q2'))
    setFacilitator(true)
    await flushMicrotasks()
    const timeoutError = Object.assign(new Error('timed out'), { kind: 'timeout' })
    fakeSession.sendEstimate.mockRejectedValueOnce(timeoutError)

    const sendPromise = participant.sendEstimate(
      itemIdOf('i1'),
      estimateOf('p-self'),
      FIRST_ROUND,
    )
    const outcome = expect(sendPromise).rejects.toMatchObject({ kind: 'disconnected' })
    link.leave()
    await vi.advanceTimersByTimeAsync(500)

    await outcome
    expect(fakeSession.sendEstimate).toHaveBeenCalledTimes(1)
  })

  it('stops retrying a pull once the session it started on is left', async () => {
    vi.useFakeTimers()
    setSessionState({
      mode: 'live',
      role: 'participant',
      participantId: participantIdOf('p-self'),
    })
    participant.open(sessionCodeOf('K7F9Q2'))
    const timeoutError = Object.assign(new Error('timed out'), { kind: 'timeout' })
    fakeSession.requestSnapshot.mockRejectedValueOnce(timeoutError)

    setFacilitator(true)
    await flushMicrotasks()
    link.leave()
    await vi.advanceTimersByTimeAsync(500)

    // The retry is never made, so nothing from the left session reaches the stores.
    expect(fakeSession.requestSnapshot).toHaveBeenCalledTimes(1)
    expect(useParticipantRoundStore.getState().liveRound).toBeNull()
  })

  it("doesn't apply a pulled snapshot that arrives after its session is left", async () => {
    setSessionState({
      mode: 'live',
      role: 'participant',
      participantId: participantIdOf('p-self'),
    })
    participant.open(sessionCodeOf('K7F9Q2'))
    let answer: (snapshot: unknown) => void = () => {}
    fakeSession.requestSnapshot.mockImplementationOnce(
      () => new Promise((resolve) => (answer = resolve)),
    )

    setFacilitator(true)
    await flushMicrotasks()
    link.leave()
    answer({
      currentItem: { id: 'i1', title: 'Stale', description: '' },
      unit: 'days',
      revealed: false,
      round: 0,
      roster: [],
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    })
    await flushMicrotasks()

    expect(useParticipantRoundStore.getState().liveRound).toBeNull()
  })

  it('does not retry a sendEstimate that fails as disconnected', async () => {
    setSessionState({
      mode: 'live',
      role: 'participant',
      participantId: participantIdOf('p-self'),
      myName: displayNameOf('Sam Rivera'),
    })
    participant.open(sessionCodeOf('K7F9Q2'))
    fakeSession.requestSnapshot.mockResolvedValue({
      currentItem: null,
      unit: 'days' as const,
      revealed: false,
      round: 0,
      roster: [],
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    })
    setFacilitator(true)
    await flushMicrotasks()

    const disconnectedError = Object.assign(new Error('link is dead'), {
      kind: 'disconnected',
    })
    fakeSession.sendEstimate.mockRejectedValueOnce(disconnectedError)

    const estimate = createEstimate({
      participantId: participantIdOf('p-self'),
      best: 1,
      likely: 2,
      worst: 3,
    })
    if (!estimate.ok) throw new Error('test fixture invalid')

    await expect(
      participant.sendEstimate(itemIdOf('i1'), estimate.value, FIRST_ROUND),
    ).rejects.toBe(disconnectedError)
    expect(fakeSession.sendEstimate).toHaveBeenCalledTimes(1)
  })

  it('resends this participant’s estimate when a snapshot shows it not yet in the roster', async () => {
    setSessionState({
      mode: 'live',
      role: 'participant',
      participantId: participantIdOf('p-self'),
      myName: displayNameOf('Sam Rivera'),
    })
    participant.open(sessionCodeOf('K7F9Q2'))
    fakeSession.requestSnapshot.mockResolvedValue({
      currentItem: { id: 'i1', title: 'Item', description: '' },
      unit: 'days' as const,
      revealed: false,
      round: 0,
      roster: [],
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    })
    setFacilitator(true)
    await flushMicrotasks()
    const mine = estimateOf('p-self')
    useParticipantRoundStore.getState().submitEstimate(mine)
    fakeSession.sendEstimate.mockClear()

    emit('facilitatorSnapshot', {
      currentItem: { id: 'i1', title: 'Item', description: '' },
      unit: 'days',
      revealed: false,
      round: 0,
      roster: [{ participantId: 'p-self', submitted: false, connected: true }],
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    })
    await flushMicrotasks()

    // The locally stored, already-validated estimate goes out as-is.
    expect(fakeSession.sendEstimate).toHaveBeenCalledTimes(1)
    expect(fakeSession.sendEstimate).toHaveBeenCalledWith('i1', mine, 0)
  })

  it('does not resend when the roster already shows this participant as submitted', async () => {
    setSessionState({
      mode: 'live',
      role: 'participant',
      participantId: participantIdOf('p-self'),
      myName: displayNameOf('Sam Rivera'),
    })
    participant.open(sessionCodeOf('K7F9Q2'))
    fakeSession.requestSnapshot.mockResolvedValue({
      currentItem: { id: 'i1', title: 'Item', description: '' },
      unit: 'days' as const,
      revealed: false,
      round: 0,
      roster: [],
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    })
    setFacilitator(true)
    await flushMicrotasks()
    useParticipantRoundStore.getState().submitEstimate(estimateOf('p1'))
    fakeSession.sendEstimate.mockClear()

    emit('facilitatorSnapshot', {
      currentItem: { id: 'i1', title: 'Item', description: '' },
      unit: 'days',
      revealed: false,
      round: 0,
      roster: [{ participantId: 'p-self', submitted: true, connected: true }],
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    })
    await flushMicrotasks()

    expect(fakeSession.sendEstimate).not.toHaveBeenCalled()
  })

  it('does not stack a second roster-triggered resend while one is already in flight', async () => {
    setSessionState({
      mode: 'live',
      role: 'participant',
      participantId: participantIdOf('p-self'),
      myName: displayNameOf('Sam Rivera'),
    })
    participant.open(sessionCodeOf('K7F9Q2'))
    fakeSession.requestSnapshot.mockResolvedValue({
      currentItem: { id: 'i1', title: 'Item', description: '' },
      unit: 'days' as const,
      revealed: false,
      round: 0,
      roster: [],
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    })
    setFacilitator(true)
    await flushMicrotasks()
    useParticipantRoundStore.getState().submitEstimate(estimateOf('p1'))
    fakeSession.sendEstimate.mockClear()
    // First resend never settles within this test, so a second snapshot
    // arriving before it does must not fire a duplicate.
    fakeSession.sendEstimate.mockImplementation(() => new Promise(() => {}))

    const unsubmittedSnapshot = {
      currentItem: { id: 'i1', title: 'Item', description: '' },
      unit: 'days' as const,
      revealed: false,
      round: 0,
      roster: [{ participantId: 'p-self', submitted: false, connected: true }],
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    }
    emit('facilitatorSnapshot', unsubmittedSnapshot)
    await flushMicrotasks()
    emit('facilitatorSnapshot', unsubmittedSnapshot)
    await flushMicrotasks()

    expect(fakeSession.sendEstimate).toHaveBeenCalledTimes(1)
  })

  it('does not prune on a participant client (roster pruning is facilitator-only)', async () => {
    setSessionState({
      mode: 'live',
      role: 'participant',
      participantId: participantIdOf('p-self'),
      myName: displayNameOf('Sam Rivera'),
    })
    participant.open(sessionCodeOf('K7F9Q2'))

    emit('announce', { participantId: participantIdOf('p-2'), name: 'Jordan' }, 'peer-2')
    emit('peerLeave', 'peer-2')

    expect(useConnectionStore.getState().participantNames[participantIdOf('p-2')]).toBe(
      'Jordan',
    )
  })
})
