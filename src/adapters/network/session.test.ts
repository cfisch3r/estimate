import { describe, expect, it, vi, beforeEach } from 'vitest'
import { createJoinSession, joinAsFacilitator, joinAsParticipant } from './session'
import type { DiagnosticsLog } from '../../application/ports/outbound/diagnosticsLog'
import type { DiagnosticEvent } from '../../domain/diagnosis/types'
import type { SessionSnapshot } from '../../domain/types'
import { createEstimate } from '../../domain/estimate'
import {
  displayNameOf,
  sessionCodeOf,
  participantIdOf,
  itemIdOf,
  sessionNameOf,
  roundNumberOf,
} from '../../domain/testFixtures'
import { FIRST_ROUND } from '../../domain/roundNumber'

const { joinRoomMock, fakeRoom } = vi.hoisted(() => {
  type Handler = ((...args: never[]) => unknown) | null
  /** A fake action: `handler` is whatever the code under test subscribed. */
  const fakeAction = (listener: 'onMessage' | 'onRequest') => {
    const action = {
      send: vi.fn(() => Promise.resolve()),
      request: vi.fn(),
      handler: null as Handler,
      [listener]: (handler: Handler) => {
        action.handler = handler
        return () => {
          action.handler = null
        }
      },
    }
    return action
  }
  const actionsByName: Record<string, ReturnType<typeof fakeAction>> = {}
  const requestActionsByName: Record<string, ReturnType<typeof fakeAction>> = {}
  /** The room listeners the code under test subscribed, by name. */
  const listeners: {
    peerJoin: ((peer: { peerId: string }) => void) | null
    peerLeave: ((peer: { peerId: string }) => void) | null
    error: ((failure: { code: string; message: string; peerId?: string }) => void) | null
  } = { peerJoin: null, peerLeave: null, error: null }
  const subscribe =
    <K extends keyof typeof listeners>(name: K) =>
    (handler: (typeof listeners)[K]) => {
      listeners[name] = handler
      return () => {
        listeners[name] = null
      }
    }
  const fakeRoom = {
    makeAction: vi.fn((name: string, config?: { kind: 'request' }) => {
      if (config?.kind === 'request') {
        requestActionsByName[name] = fakeAction('onRequest')
        return requestActionsByName[name]
      }
      actionsByName[name] = fakeAction('onMessage')
      return actionsByName[name]
    }),
    onPeerJoin: subscribe('peerJoin'),
    onPeerLeave: subscribe('peerLeave'),
    onError: subscribe('error'),
    leave: vi.fn(() => Promise.resolve()),
    listeners,
    actionsByName,
    requestActionsByName,
  }
  const joinRoomMock = vi.fn(
    (
      _config: {
        appId: string
        identity?: string
        password?: string
        rtcPolyfill?: typeof RTCPeerConnection
      },
      _roomId: string,
    ) => fakeRoom,
  )
  return { joinRoomMock, fakeRoom }
})

vi.mock('trystero', () => ({ joinRoom: joinRoomMock }))

beforeEach(() => {
  joinRoomMock.mockClear()
  fakeRoom.leave.mockClear()
  fakeRoom.listeners.peerJoin = null
  fakeRoom.listeners.peerLeave = null
  fakeRoom.listeners.error = null
})

/** Trystero reports a peer joining the room. */
function peerJoins(peerId: string) {
  fakeRoom.listeners.peerJoin?.({ peerId })
}

/** Trystero reports a peer leaving the room. */
function peerLeaves(peerId: string) {
  fakeRoom.listeners.peerLeave?.({ peerId })
}

/** Trystero reports a room error. */
function roomFails(failure: { code: string; message: string; peerId?: string }) {
  const onError = fakeRoom.listeners.error
  if (!onError) throw new Error('expected an onError subscription')
  onError(failure)
}

const snapshot: SessionSnapshot = {
  currentItem: null,
  sessionName: sessionNameOf('Sprint'),
  unit: 'days' as const,
  revealed: false,
  round: FIRST_ROUND,
  roster: [],
  submissions: [],
  finalizedItemIds: [],
  finalResult: null,
}

/** Delivers an inbound message on the fake room's `name` action from `peerId`. */
function deliver(name: string, data: unknown, peerId: string) {
  const onMessage = fakeRoom.actionsByName[name]!.handler as (
    data: unknown,
    context: { peerId: string },
  ) => void
  onMessage(data, { peerId })
}

/** Answers an inbound request on the fake room's `name` action from `peerId`. */
function answer(name: string, data: unknown, peerId: string) {
  const onRequest = fakeRoom.requestActionsByName[name]!.handler as (
    data: unknown,
    context: { peerId: string },
  ) => unknown
  return () => onRequest(data, { peerId })
}

const facilitatorAnnounce = { participantId: 'facilitator', name: 'Facilitator' }

describe('a live session, either role', () => {
  it('joins the trystero room using the session id as the room id', () => {
    joinAsParticipant('session-abc')

    expect(joinRoomMock).toHaveBeenCalledWith(
      expect.objectContaining({ appId: expect.any(String) }),
      'session-abc',
    )
  })

  it('passes an optional password through to the room config', () => {
    joinAsFacilitator('session-abc', { password: 'shh' })

    expect(joinRoomMock).toHaveBeenCalledWith(
      expect.objectContaining({ password: 'shh' }),
      'session-abc',
    )
  })

  it('reflects a peer join in getConnectionState', () => {
    const session = joinAsParticipant('session-abc')

    peerJoins('peer-1')

    expect(session.getConnectionState()).toEqual({
      status: 'connected',
      peerIds: ['peer-1'],
    })
  })

  it('notifies onPeerLeave subscribers when a peer leaves', () => {
    const session = joinAsFacilitator('session-abc')
    peerJoins('peer-1')
    const cb = vi.fn()
    session.onPeerLeave(cb)

    peerLeaves('peer-1')

    expect(cb).toHaveBeenCalledWith('peer-1')
  })

  it('keeps no Trystero identity of its own: the participant id is ours', () => {
    joinAsParticipant('session-abc')

    expect(joinRoomMock).toHaveBeenCalledWith(
      expect.objectContaining({ identity: 'none' }),
      'session-abc',
    )
  })

  it.each(['peer-connect-failed', 'decrypt-failed', 'handshake-failed'])(
    'marks the connection disconnected on a %s room error, as 0.26 did on a join error',
    (code) => {
      const session = joinAsParticipant('session-abc')

      roomFails({ code, message: 'it failed', peerId: 'peer-1' })

      expect(session.getConnectionState().status).toBe('disconnected')
    },
  )

  it.each(['relay-failed', 'peer-error', 'identity-failed', 'room-full', 'banned'])(
    'leaves the connection status alone on a %s room error',
    (code) => {
      const session = joinAsParticipant('session-abc')
      peerJoins('peer-1')

      roomFails({ code, message: 'it failed' })

      expect(session.getConnectionState().status).toBe('connected')
    },
  )

  it('leave() tears down the underlying room', () => {
    const session = joinAsFacilitator('session-abc')

    session.leave()

    expect(fakeRoom.leave).toHaveBeenCalled()
  })

  it('leave() drops a failed leave rather than leaving its rejection unhandled', async () => {
    const session = joinAsFacilitator('session-abc')
    const failed = Promise.reject(new Error('teardown failed'))
    const caught = vi.spyOn(failed, 'catch')
    fakeRoom.leave.mockReturnValueOnce(failed)

    session.leave()

    expect(caught).toHaveBeenCalledTimes(1)
    await expect(failed.catch(() => 'dropped')).resolves.toBe('dropped')
  })

  it('sendAnnounce delegates to the underlying announce action', () => {
    const session = joinAsParticipant('session-abc')

    session.sendAnnounce({
      participantId: participantIdOf('p-1'),
      name: displayNameOf('Sam Rivera'),
    })

    expect(fakeRoom.actionsByName.announce!.send).toHaveBeenCalledWith({
      participantId: participantIdOf('p-1'),
      name: 'Sam Rivera',
    })
  })

  it('onAnnounce subscribers receive validated inbound announce messages', () => {
    const session = joinAsFacilitator('session-abc')
    const cb = vi.fn()
    session.onAnnounce(cb)

    deliver('announce', { participantId: 'p-2', name: '  Jordan  ' }, 'peer-2')

    expect(cb).toHaveBeenCalledWith({ participantId: 'p-2', name: 'Jordan' }, 'peer-2')
  })
})

describe('the facilitator session', () => {
  it('sends a snapshot through the syncState action', () => {
    const session = joinAsFacilitator('session-abc')

    session.sendSnapshot(snapshot)

    expect(fakeRoom.actionsByName.syncState!.send).toHaveBeenCalledWith(snapshot)
  })

  it('answers a snapshot request through its registered responder', () => {
    const session = joinAsFacilitator('session-abc')
    session.onSnapshotRequest(() => snapshot)

    expect(answer('requestSnapshot', null, 'peer-2')()).toBe(snapshot)
  })

  it('takes an estimate and acks it', () => {
    const session = joinAsFacilitator('session-abc')
    const cb = vi.fn()
    session.onEstimate(cb)
    const estimate = { participantId: 'p-2', best: 1, likely: 2, worst: 3 }

    const ack = answer(
      'submitEstimate',
      { itemId: 'item-1', round: 0, estimate },
      'peer-2',
    )()

    expect(ack).toEqual({ ok: true })
    expect(cb).toHaveBeenCalledTimes(1)
    expect(cb).toHaveBeenCalledWith('item-1', estimate, 'peer-2', 0)
  })

  it('acks an estimate while nothing subscribes, as between a teardown and leaving the room', () => {
    const session = joinAsFacilitator('session-abc')
    const cb = vi.fn()
    session.onEstimate(cb)()
    const estimate = { participantId: 'p-2', best: 1, likely: 2, worst: 3 }

    const ack = answer(
      'submitEstimate',
      { itemId: 'item-1', round: 0, estimate },
      'peer-2',
    )()

    expect(ack).toEqual({ ok: true })
    expect(cb).not.toHaveBeenCalled()
  })

  it('refuses a malformed estimate', () => {
    joinAsFacilitator('session-abc')
    const estimate = { participantId: 'p-2', best: 9, likely: 2, worst: 3 }

    expect(
      answer('submitEstimate', { itemId: 'item-1', round: 0, estimate }, 'peer-2'),
    ).toThrow('Malformed')
  })

  it('refuses a snapshot request before a responder is set, and after it is removed', () => {
    const session = joinAsFacilitator('session-abc')

    expect(answer('requestSnapshot', null, 'peer-2')).toThrow('no snapshot to give')

    const stop = session.onSnapshotRequest(() => snapshot)
    stop()

    expect(answer('requestSnapshot', null, 'peer-2')).toThrow('no snapshot to give')
  })
})

describe('the participant session', () => {
  it('has no facilitator until the facilitator announces itself', () => {
    const session = joinAsParticipant('session-abc')
    peerJoins('peer-f')

    expect(session.hasFacilitator()).toBe(false)
    deliver('announce', facilitatorAnnounce, 'peer-f')
    expect(session.hasFacilitator()).toBe(true)
  })

  it("doesn't take another participant's announce for the facilitator's", () => {
    const session = joinAsParticipant('session-abc')
    const cb = vi.fn()
    session.onFacilitatorSnapshot(cb)
    deliver('announce', facilitatorAnnounce, 'peer-f')

    deliver('announce', { participantId: 'p-x', name: 'Alex' }, 'peer-x')
    deliver('syncState', snapshot, 'peer-x')
    deliver('syncState', { ...snapshot, round: 1 }, 'peer-f')

    expect(cb).toHaveBeenCalledTimes(1)
    expect(cb).toHaveBeenCalledWith({ ...snapshot, round: 1 })
  })

  it("takes a snapshot from the facilitator's peer", () => {
    const session = joinAsParticipant('session-abc')
    const cb = vi.fn()
    session.onFacilitatorSnapshot(cb)
    deliver('announce', facilitatorAnnounce, 'peer-f')

    deliver('syncState', snapshot, 'peer-f')

    expect(cb).toHaveBeenCalledTimes(1)
    expect(cb).toHaveBeenCalledWith(snapshot)
  })

  it('drops a snapshot from another peer', () => {
    const session = joinAsParticipant('session-abc')
    const cb = vi.fn()
    session.onFacilitatorSnapshot(cb)
    deliver('announce', facilitatorAnnounce, 'peer-f')

    deliver('syncState', snapshot, 'peer-x')

    expect(cb).not.toHaveBeenCalled()
  })

  it('drops a snapshot that arrives before the facilitator announced itself', () => {
    const session = joinAsParticipant('session-abc')
    const cb = vi.fn()
    session.onFacilitatorSnapshot(cb)

    deliver('syncState', snapshot, 'peer-f')

    expect(cb).not.toHaveBeenCalled()
  })

  it("forgets the facilitator when its peer leaves, and drops that peer's snapshots", () => {
    const session = joinAsParticipant('session-abc')
    const snapshots = vi.fn()
    const changes = vi.fn()
    session.onFacilitatorSnapshot(snapshots)
    peerJoins('peer-f')
    deliver('announce', facilitatorAnnounce, 'peer-f')
    session.onFacilitatorChange(changes)

    peerLeaves('peer-f')
    deliver('syncState', snapshot, 'peer-f')

    expect(session.hasFacilitator()).toBe(false)
    expect(changes).toHaveBeenCalledTimes(1)
    expect(changes).toHaveBeenCalledWith(false)
    expect(snapshots).not.toHaveBeenCalled()
  })

  it('keeps the facilitator when another peer leaves', () => {
    const session = joinAsParticipant('session-abc')
    peerJoins('peer-f')
    peerJoins('peer-x')
    deliver('announce', facilitatorAnnounce, 'peer-f')

    peerLeaves('peer-x')

    expect(session.hasFacilitator()).toBe(true)
  })

  it('keeps the first facilitator while another peer claims to be it', () => {
    const session = joinAsParticipant('session-abc')
    const snapshots = vi.fn()
    const changes = vi.fn()
    session.onFacilitatorSnapshot(snapshots)
    peerJoins('peer-f')
    peerJoins('peer-x')
    deliver('announce', facilitatorAnnounce, 'peer-f')
    session.onFacilitatorChange(changes)

    deliver('announce', facilitatorAnnounce, 'peer-x')
    deliver('syncState', { ...snapshot, round: 9 }, 'peer-x')
    deliver('syncState', snapshot, 'peer-f')

    expect(changes).not.toHaveBeenCalled()
    expect(snapshots).toHaveBeenCalledTimes(1)
    expect(snapshots).toHaveBeenCalledWith(snapshot)
  })

  it('follows a facilitator that reloads: its new peer takes over once the old one leaves', () => {
    const session = joinAsParticipant('session-abc')
    const snapshots = vi.fn()
    const changes = vi.fn()
    session.onFacilitatorSnapshot(snapshots)
    peerJoins('peer-f')
    deliver('announce', facilitatorAnnounce, 'peer-f')
    session.onFacilitatorChange(changes)

    // The reloaded tab announces before the old connection is reported gone.
    peerJoins('peer-f2')
    deliver('announce', facilitatorAnnounce, 'peer-f2')
    peerLeaves('peer-f')
    deliver('syncState', snapshot, 'peer-f')
    deliver('syncState', { ...snapshot, round: 1 }, 'peer-f2')

    expect(changes.mock.calls).toEqual([[true]])
    expect(session.hasFacilitator()).toBe(true)
    expect(snapshots).toHaveBeenCalledTimes(1)
    expect(snapshots).toHaveBeenCalledWith({ ...snapshot, round: 1 })
  })

  it('reports no change when the facilitator announces itself again unchanged', () => {
    const session = joinAsParticipant('session-abc')
    const changes = vi.fn()
    deliver('announce', facilitatorAnnounce, 'peer-f')
    session.onFacilitatorChange(changes)

    deliver('announce', facilitatorAnnounce, 'peer-f')

    expect(changes).not.toHaveBeenCalled()
  })

  it("sends an estimate to the facilitator's peer", async () => {
    const session = joinAsParticipant('session-abc')
    const estimate = createEstimate({
      participantId: participantIdOf('a'),
      best: 1,
      likely: 2,
      worst: 3,
    })
    if (!estimate.ok) throw new Error('test fixture invalid')
    fakeRoom.requestActionsByName.submitEstimate!.request.mockResolvedValue({ ok: true })
    deliver('announce', facilitatorAnnounce, 'peer-f')

    await session.sendEstimate(itemIdOf('item-1'), estimate.value, roundNumberOf(2))

    expect(fakeRoom.requestActionsByName.submitEstimate!.request).toHaveBeenCalledWith(
      { itemId: 'item-1', estimate: estimate.value, round: 2 },
      { target: 'peer-f', timeoutMs: 800 },
    )
  })

  it("sends to the facilitator's new peer once its old one has left", async () => {
    const session = joinAsParticipant('session-abc')
    const estimate = createEstimate({
      participantId: participantIdOf('a'),
      best: 1,
      likely: 2,
      worst: 3,
    })
    if (!estimate.ok) throw new Error('test fixture invalid')
    fakeRoom.requestActionsByName.submitEstimate!.request.mockResolvedValue({ ok: true })
    fakeRoom.requestActionsByName.requestSnapshot!.request.mockResolvedValue(snapshot)
    peerJoins('peer-f')
    deliver('announce', facilitatorAnnounce, 'peer-f')

    deliver('announce', facilitatorAnnounce, 'peer-f2')
    peerLeaves('peer-f')
    await session.sendEstimate(itemIdOf('item-1'), estimate.value, FIRST_ROUND)
    await session.requestSnapshot()

    expect(fakeRoom.requestActionsByName.submitEstimate!.request).toHaveBeenCalledWith(
      expect.anything(),
      { target: 'peer-f2', timeoutMs: 800 },
    )
    expect(fakeRoom.requestActionsByName.requestSnapshot!.request).toHaveBeenCalledWith(
      null,
      { target: 'peer-f2', timeoutMs: 800 },
    )
  })

  it("requests a snapshot from the facilitator's peer", async () => {
    const session = joinAsParticipant('session-abc')
    fakeRoom.requestActionsByName.requestSnapshot!.request.mockResolvedValue(snapshot)
    deliver('announce', facilitatorAnnounce, 'peer-f')

    const result = await session.requestSnapshot()

    expect(fakeRoom.requestActionsByName.requestSnapshot!.request).toHaveBeenCalledWith(
      null,
      { target: 'peer-f', timeoutMs: 800 },
    )
    expect(result).toEqual(snapshot)
  })

  it('rejects an estimate and a snapshot request as disconnected while no facilitator is known', async () => {
    const session = joinAsParticipant('session-abc')
    const estimate = createEstimate({
      participantId: participantIdOf('a'),
      best: 1,
      likely: 2,
      worst: 3,
    })
    if (!estimate.ok) throw new Error('test fixture invalid')

    await expect(
      session.sendEstimate(itemIdOf('item-1'), estimate.value, FIRST_ROUND),
    ).rejects.toMatchObject({
      kind: 'disconnected',
    })
    await expect(session.requestSnapshot()).rejects.toMatchObject({
      kind: 'disconnected',
    })
    expect(fakeRoom.requestActionsByName.submitEstimate!.request).not.toHaveBeenCalled()
    expect(fakeRoom.requestActionsByName.requestSnapshot!.request).not.toHaveBeenCalled()
  })

  it('refuses an estimate and a snapshot request from another peer', () => {
    joinAsParticipant('session-abc')
    const estimate = { participantId: 'p-2', best: 1, likely: 2, worst: 3 }

    expect(
      answer('submitEstimate', { itemId: 'item-1', round: 0, estimate }, 'peer-x'),
    ).toThrow('takes no estimates')
    expect(answer('requestSnapshot', null, 'peer-x')).toThrow('no snapshot to give')
  })
})

/** A diagnostics log that keeps what it's given, for asserting on. */
function fakeDiagnostics() {
  const events: DiagnosticEvent[] = []
  const diagnostics: DiagnosticsLog = {
    record: (event) => events.push(event),
    read: () => ({ available: true, entries: [], userAgent: '' }),
    clear: () => {},
  }
  return { events, diagnostics }
}

describe('createJoinSession', () => {
  it('records peers joining and leaving by a shortened peer id', () => {
    const { events, diagnostics } = fakeDiagnostics()
    createJoinSession({ diagnostics }).asParticipant(sessionCodeOf('session-abc'))

    peerJoins('abcdefghijklmnop')
    peerLeaves('abcdefghijklmnop')

    expect(events).toEqual([
      { kind: 'peer-join', peer: 'abcdef' },
      { kind: 'peer-leave', peer: 'abcdef' },
    ])
  })

  it("records Trystero's room error with the peer id shortened, and still disconnects", () => {
    const { events, diagnostics } = fakeDiagnostics()
    const session = createJoinSession({ diagnostics }).asParticipant(
      sessionCodeOf('session-abc'),
    )

    roomFails({
      code: 'decrypt-failed',
      message: 'incorrect password for overlapping room (abcdefghijklmnop)',
      peerId: 'abcdefghijklmnop',
    })

    expect(events).toEqual([
      {
        kind: 'join-error',
        error: 'incorrect password for overlapping room (abcdef)',
        peer: 'abcdef',
      },
    ])
    expect(session.getConnectionState().status).toBe('disconnected')
  })

  it('records a room error that is no join failure by its code only, never its text', () => {
    const { events, diagnostics } = fakeDiagnostics()
    createJoinSession({ diagnostics }).asParticipant(sessionCodeOf('session-abc'))

    roomFails({
      code: 'relay-failed',
      message: "WebSocket connection to 'wss://relay.example' failed",
    })
    roomFails({ code: 'peer-error', message: 'peer error', peerId: 'abcdefghijklmnop' })

    expect(events).toEqual([
      { kind: 'room-error', code: 'relay-failed' },
      { kind: 'room-error', code: 'peer-error', peer: 'abcdef' },
    ])
  })

  it('records a join failure that names no peer without a peer', () => {
    const { events, diagnostics } = fakeDiagnostics()
    createJoinSession({ diagnostics }).asParticipant(sessionCodeOf('session-abc'))

    roomFails({ code: 'handshake-failed', message: 'handshake failed' })

    expect(events).toEqual([{ kind: 'join-error', error: 'handshake failed' }])
  })

  it('hands Trystero a recording RTCPeerConnection that records into the log', () => {
    class BrowserPeerConnection extends EventTarget {}
    vi.stubGlobal('RTCPeerConnection', BrowserPeerConnection)
    try {
      const { diagnostics } = fakeDiagnostics()
      createJoinSession({ diagnostics }).asParticipant(sessionCodeOf('session-abc'))

      const polyfill = joinRoomMock.mock.calls[0]?.[0].rtcPolyfill
      expect(polyfill && new polyfill()).toBeInstanceOf(BrowserPeerConnection)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('records a peer that Trystero reports twice only once', () => {
    const { events, diagnostics } = fakeDiagnostics()
    createJoinSession({ diagnostics }).asParticipant(sessionCodeOf('session-abc'))

    peerJoins('abcdefghijklmnop')
    peerJoins('abcdefghijklmnop')

    expect(events).toEqual([{ kind: 'peer-join', peer: 'abcdef' }])
  })

  it('hands every join the same recording class, so attempts are numbered across rejoins', () => {
    vi.stubGlobal('RTCPeerConnection', class extends EventTarget {})
    try {
      const { diagnostics } = fakeDiagnostics()
      const join = createJoinSession({ diagnostics })
      join.asFacilitator(sessionCodeOf('session-abc'))
      join.asParticipant(sessionCodeOf('session-abc'))

      const [first, second] = joinRoomMock.mock.calls.map(
        ([config]) => config.rtcPolyfill,
      )
      expect(first).toBeDefined()
      expect(second).toBe(first)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
