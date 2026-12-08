import { describe, expect, it, vi } from 'vitest'
import { createTypedActions, MAX_ANNOUNCE_NAME_LENGTH, type ActionRoom } from './actions'
import { computeCI90, createEstimate } from '../../domain/estimate'
import type { SessionSnapshot } from '../../domain/types'

/** A fake message action. `deliver` is the handler the code under test
 *  subscribed with `onMessage`, so a test calls it as an incoming message. */
function makeFakeAction() {
  const action = {
    send: vi.fn((_data: unknown) => Promise.resolve()),
    deliver: null as ((data: unknown, ctx: { peerId: string }) => void) | null,
    onMessage: (handler: (data: unknown, ctx: { peerId: string }) => void) => {
      action.deliver = handler
      return () => {
        action.deliver = null
      }
    },
  }
  return action
}

/** A fake request action. `handle` is the handler the code under test
 *  subscribed with `onRequest`, so a test calls it as an incoming request. */
function makeFakeRequestAction() {
  const action = {
    request: vi.fn(),
    handle: null as ((data: unknown, ctx: { peerId: string }) => unknown) | null,
    onRequest: (handler: (data: unknown, ctx: { peerId: string }) => unknown) => {
      action.handle = handler
      return () => {
        action.handle = null
      }
    },
  }
  return action
}

function makeFakeRoom() {
  const actionsByName: Record<string, ReturnType<typeof makeFakeAction>> = {}
  const requestActionsByName: Record<
    string,
    ReturnType<typeof makeFakeRequestAction>
  > = {}
  const room: ActionRoom = {
    makeAction: vi.fn((name: string, config?: { kind: 'request' }) => {
      if (config?.kind === 'request') {
        requestActionsByName[name] = makeFakeRequestAction()
        return requestActionsByName[name] as never
      }
      actionsByName[name] = makeFakeAction()
      return actionsByName[name] as never
    }) as ActionRoom['makeAction'],
  }
  return { room, actionsByName, requestActionsByName }
}

const validEstimate = createEstimate({ participantId: 'a', best: 1, likely: 2, worst: 3 })
if (!validEstimate.ok) throw new Error('test fixture invalid')

describe('createTypedActions', () => {
  it('requests delivery of an estimate (with its item id) targeted at the given peer', async () => {
    const { room, requestActionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    requestActionsByName.submitEstimate!.request.mockResolvedValue({ ok: true })

    await actions.sendEstimate('item-1', validEstimate.value, 2, 'facilitator-peer')

    expect(requestActionsByName.submitEstimate!.request).toHaveBeenCalledWith(
      { itemId: 'item-1', estimate: validEstimate.value, round: 2 },
      { target: 'facilitator-peer', timeoutMs: 800 },
    )
  })

  it('rejects with the underlying request error when delivery fails', async () => {
    const { room, requestActionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const error = Object.assign(new Error('timed out'), { kind: 'timeout' })
    requestActionsByName.submitEstimate!.request.mockRejectedValue(error)

    await expect(
      actions.sendEstimate('item-1', validEstimate.value, 2, 'facilitator-peer'),
    ).rejects.toBe(error)
  })

  it('installs no request handler of its own: each role session installs its rules', () => {
    const { room, requestActionsByName } = makeFakeRoom()
    createTypedActions(room)

    expect(requestActionsByName.submitEstimate!.handle).toBeNull()
    expect(requestActionsByName.requestSnapshot!.handle).toBeNull()
  })

  it('takes a valid incoming estimate, with its item id and round, and acks it', () => {
    const { room, requestActionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.takeEstimates(cb)

    const ack = requestActionsByName.submitEstimate!.handle?.(
      {
        itemId: 'item-1',
        round: 2,
        estimate: { participantId: 'b', best: 1, likely: 2, worst: 3 },
      },
      { peerId: 'peer-1' },
    )

    expect(cb).toHaveBeenCalledTimes(1)
    expect(cb).toHaveBeenCalledWith({
      itemId: 'item-1',
      estimate: { participantId: 'b', best: 1, likely: 2, worst: 3 },
      peerId: 'peer-1',
      round: 2,
    })
    expect(ack).toEqual({ ok: true })
  })

  it('forwards an incoming estimate with round undefined when the envelope omits it', () => {
    const { room, requestActionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.takeEstimates(cb)

    requestActionsByName.submitEstimate!.handle?.(
      {
        itemId: 'item-1',
        estimate: { participantId: 'b', best: 1, likely: 2, worst: 3 },
      },
      { peerId: 'peer-1' },
    )

    expect(cb).toHaveBeenCalledTimes(1)
    expect(cb).toHaveBeenCalledWith({
      itemId: 'item-1',
      estimate: { participantId: 'b', best: 1, likely: 2, worst: 3 },
      peerId: 'peer-1',
      round: undefined,
    })
  })

  it('accepts a bare estimate with no envelope (an older peer) under an empty item id', () => {
    const { room, requestActionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.takeEstimates(cb)

    requestActionsByName.submitEstimate!.handle?.(
      { participantId: 'b', best: 1, likely: 2, worst: 3 },
      { peerId: 'peer-1' },
    )

    expect(cb).toHaveBeenCalledTimes(1)
    expect(cb).toHaveBeenCalledWith({
      itemId: '',
      estimate: { participantId: 'b', best: 1, likely: 2, worst: 3 },
      peerId: 'peer-1',
      round: undefined,
    })
  })

  it('throws (surfacing a failure to the sender) on a malformed incoming estimate instead of forwarding it', () => {
    const { room, requestActionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.takeEstimates(cb)

    expect(() =>
      requestActionsByName.submitEstimate!.handle?.(
        {
          itemId: 'item-1',
          estimate: { participantId: 'b', best: 9, likely: 2, worst: 3 },
        },
        { peerId: 'peer-1' },
      ),
    ).toThrow()
    expect(cb).not.toHaveBeenCalled()
  })

  it('throws on a completely malformed incoming estimate (missing fields)', () => {
    const { room, requestActionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.takeEstimates(cb)

    expect(() =>
      requestActionsByName.submitEstimate!.handle?.({}, { peerId: 'peer-1' }),
    ).toThrow()
    expect(() =>
      requestActionsByName.submitEstimate!.handle?.(
        { itemId: 'x' },
        { peerId: 'peer-1' },
      ),
    ).toThrow()
    expect(cb).not.toHaveBeenCalled()
  })

  it('throws on a null incoming estimate', () => {
    const { room, requestActionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.takeEstimates(cb)

    expect(() =>
      requestActionsByName.submitEstimate!.handle?.(null, { peerId: 'peer-1' }),
    ).toThrow()
    expect(cb).not.toHaveBeenCalled()
  })

  const item = { id: 'item-1', title: 'Retry queue', description: 'exponential backoff' }

  it('sends a snapshot through the syncState action', () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const snapshot: SessionSnapshot = {
      currentItem: item,
      sessionName: 'Sprint 42',
      unit: 'weeks' as const,
      revealed: false,
      round: 3,
      roster: [{ participantId: 'a', submitted: false, connected: true }],
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    }

    actions.sendSyncState(snapshot)

    expect(actionsByName.syncState!.send).toHaveBeenCalledWith(snapshot)
  })

  it('drops a broadcast that fails rather than leaving its rejection unhandled', async () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const failed = Promise.reject(Object.assign(new Error('left'), { kind: 'aborted' }))
    const caught = vi.spyOn(failed, 'catch')
    actionsByName.syncState!.send.mockReturnValueOnce(failed)
    actionsByName.announce!.send.mockReturnValueOnce(failed)

    actions.sendSyncState({
      currentItem: null,
      sessionName: '',
      unit: 'days',
      revealed: false,
      round: 0,
      roster: [],
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    })
    actions.sendAnnounce({ participantId: 'p-1', name: 'Sam' })

    expect(caught).toHaveBeenCalledTimes(2)
    await expect(failed.catch(() => 'dropped')).resolves.toBe('dropped')
  })

  it('filters invalid submissions out of an incoming snapshot before forwarding', () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.onSyncState(cb)

    actionsByName.syncState!.deliver?.(
      {
        currentItem: item,
        unit: 'days',
        revealed: true,
        round: 1,
        submissions: [
          { participantId: 'a', best: 1, likely: 2, worst: 3 },
          { participantId: 'b', best: 9, likely: 2, worst: 3 },
        ],
        finalizedItemIds: ['item-0'],
        finalResult: null,
      },
      { peerId: 'peer-1' },
    )

    expect(cb).toHaveBeenCalledWith(
      {
        currentItem: item,
        sessionName: '',
        unit: 'days',
        revealed: true,
        round: 1,
        roster: [],
        submissions: [{ participantId: 'a', best: 1, likely: 2, worst: 3 }],
        finalizedItemIds: ['item-0'],
        finalResult: null,
      },
      'peer-1',
    )
  })

  it('drops a completely malformed submission entry without losing the rest of the snapshot', () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.onSyncState(cb)

    actionsByName.syncState!.deliver?.(
      {
        currentItem: item,
        unit: 'days',
        revealed: true,
        round: 1,
        submissions: [null, { participantId: 'a', best: 1, likely: 2, worst: 3 }],
        finalizedItemIds: ['item-0'],
        finalResult: null,
      },
      { peerId: 'peer-1' },
    )

    expect(cb).toHaveBeenCalledWith(
      {
        currentItem: item,
        sessionName: '',
        unit: 'days',
        revealed: true,
        round: 1,
        roster: [],
        submissions: [{ participantId: 'a', best: 1, likely: 2, worst: 3 }],
        finalizedItemIds: ['item-0'],
        finalResult: null,
      },
      'peer-1',
    )
  })

  it('drops the estimates of a snapshot that is not revealed yet', () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.onSyncState(cb)

    actionsByName.syncState!.deliver?.(
      {
        currentItem: item,
        unit: 'days',
        revealed: false,
        round: 1,
        submissions: [{ participantId: 'a', best: 1, likely: 2, worst: 3 }],
        finalizedItemIds: [],
        finalResult: null,
      },
      { peerId: 'peer-1' },
    )

    expect(cb).toHaveBeenCalledTimes(1)
    expect(cb).toHaveBeenCalledWith(
      expect.objectContaining({ revealed: false, submissions: [] }),
      'peer-1',
    )
  })

  it('filters malformed entries out of an incoming snapshot roster before forwarding', () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.onSyncState(cb)

    actionsByName.syncState!.deliver?.(
      {
        currentItem: item,
        unit: 'days',
        round: 1,
        roster: [
          { participantId: 'a', submitted: true, connected: true },
          { participantId: 'b', submitted: 'yes', connected: true },
          null,
        ],
        submissions: [],
        finalizedItemIds: [],
        finalResult: null,
      },
      { peerId: 'peer-1' },
    )

    expect(cb).toHaveBeenCalledWith(
      expect.objectContaining({
        roster: [{ participantId: 'a', submitted: true, connected: true }],
      }),
      'peer-1',
    )
  })

  it('forwards the revealed flag from an incoming snapshot', () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.onSyncState(cb)

    actionsByName.syncState!.deliver?.(
      {
        currentItem: item,
        unit: 'days',
        revealed: true,
        submissions: [],
        finalizedItemIds: [],
        finalResult: null,
      },
      { peerId: 'peer-1' },
    )

    expect(cb).toHaveBeenCalledWith(expect.objectContaining({ revealed: true }), 'peer-1')
  })

  it('forwards a valid final result and treats a missing one as none', () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.onSyncState(cb)
    const finalResult = { min: 2, expected: 3, max: 6, ci90: computeCI90(3, 2, 6) }

    actionsByName.syncState!.deliver?.(
      {
        currentItem: item,
        unit: 'days',
        submissions: [],
        finalizedItemIds: [],
        finalResult,
      },
      { peerId: 'peer-1' },
    )
    actionsByName.syncState!.deliver?.(
      { currentItem: item, unit: 'days', submissions: [], finalizedItemIds: [] },
      { peerId: 'peer-2' },
    )

    expect(cb).toHaveBeenCalledTimes(2)
    expect(cb).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ finalResult }),
      'peer-1',
    )
    expect(cb).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ currentItem: item, finalResult: null }),
      'peer-2',
    )
  })

  it('falls back to 0 when an incoming snapshot has a missing or non-number round', () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.onSyncState(cb)

    actionsByName.syncState!.deliver?.(
      { currentItem: item, unit: 'days', submissions: [], finalizedItemIds: [] },
      { peerId: 'peer-1' },
    )
    actionsByName.syncState!.deliver?.(
      {
        currentItem: item,
        unit: 'days',
        round: 'two',
        submissions: [],
        finalizedItemIds: [],
        finalResult: null,
      },
      { peerId: 'peer-2' },
    )

    expect(cb).toHaveBeenNthCalledWith(1, expect.objectContaining({ round: 0 }), 'peer-1')
    expect(cb).toHaveBeenNthCalledWith(2, expect.objectContaining({ round: 0 }), 'peer-2')
  })

  it('drops a non-object incoming snapshot without throwing', () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.onSyncState(cb)

    expect(() => {
      actionsByName.syncState!.deliver?.(null, { peerId: 'peer-1' })
    }).not.toThrow()
    expect(cb).not.toHaveBeenCalled()
  })

  it('drops an incoming snapshot with a malformed currentItem/finalizedItemIds shape', () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.onSyncState(cb)

    actionsByName.syncState!.deliver?.(
      { currentItem: { id: 42 }, submissions: [], finalizedItemIds: 'oops' },
      { peerId: 'peer-1' },
    )

    expect(cb).not.toHaveBeenCalled()
  })

  it('drops an incoming snapshot whose currentItem is missing title/description', () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.onSyncState(cb)

    actionsByName.syncState!.deliver?.(
      { currentItem: { id: 'item-1' }, submissions: [], finalizedItemIds: [] },
      { peerId: 'peer-1' },
    )

    expect(cb).not.toHaveBeenCalled()
  })

  it('accepts an incoming snapshot with a null currentItem', () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.onSyncState(cb)

    actionsByName.syncState!.deliver?.(
      { currentItem: null, unit: 'days', submissions: [], finalizedItemIds: [] },
      { peerId: 'peer-1' },
    )

    expect(cb).toHaveBeenCalledWith(
      {
        currentItem: null,
        sessionName: '',
        unit: 'days',
        revealed: false,
        round: 0,
        roster: [],
        submissions: [],
        finalizedItemIds: [],
        finalResult: null,
      },
      'peer-1',
    )
  })

  it('falls back to days when an incoming snapshot has a missing or unknown unit', () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.onSyncState(cb)

    actionsByName.syncState!.deliver?.(
      { currentItem: item, submissions: [], finalizedItemIds: [] },
      { peerId: 'peer-1' },
    )
    actionsByName.syncState!.deliver?.(
      { currentItem: item, unit: 'fortnights', submissions: [], finalizedItemIds: [] },
      { peerId: 'peer-2' },
    )

    expect(cb).toHaveBeenNthCalledWith(
      1,
      {
        currentItem: item,
        sessionName: '',
        unit: 'days',
        revealed: false,
        round: 0,
        roster: [],
        submissions: [],
        finalizedItemIds: [],
        finalResult: null,
      },
      'peer-1',
    )
    expect(cb).toHaveBeenNthCalledWith(
      2,
      {
        currentItem: item,
        sessionName: '',
        unit: 'days',
        revealed: false,
        round: 0,
        roster: [],
        submissions: [],
        finalizedItemIds: [],
        finalResult: null,
      },
      'peer-2',
    )
  })

  it('requests a snapshot from the given peer through the requestSnapshot action', async () => {
    const { room, requestActionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const snapshot: SessionSnapshot = {
      currentItem: null,
      sessionName: '',
      unit: 'days' as const,
      revealed: false,
      round: 0,
      roster: [],
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    }
    requestActionsByName.requestSnapshot!.request.mockResolvedValue(snapshot)

    const result = await actions.requestSnapshot('facilitator-peer')

    expect(requestActionsByName.requestSnapshot!.request).toHaveBeenCalledWith(null, {
      target: 'facilitator-peer',
      timeoutMs: 800,
    })
    expect(result).toEqual(snapshot)
  })

  it('sanitizes the roster/submissions of a pulled snapshot the same as a pushed one', async () => {
    const { room, requestActionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    requestActionsByName.requestSnapshot!.request.mockResolvedValue({
      currentItem: null,
      unit: 'days',
      revealed: false,
      round: 0,
      roster: [
        { participantId: 'a', submitted: true, connected: true },
        { participantId: 'b', submitted: 'yes', connected: true },
      ],
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    })

    const result = await actions.requestSnapshot('facilitator-peer')

    expect(result.roster).toEqual([
      { participantId: 'a', submitted: true, connected: true },
    ])
  })

  it('rejects when a requestSnapshot response is malformed, rather than handing it to the store untrusted', async () => {
    const { room, requestActionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    requestActionsByName.requestSnapshot!.request.mockResolvedValue({
      currentItem: { id: 42 },
      finalizedItemIds: 'oops',
      finalResult: null,
    })

    await expect(actions.requestSnapshot('facilitator-peer')).rejects.toThrow()
  })

  it('answers a requestSnapshot pull through the installed answer', () => {
    const { room, requestActionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const snapshot: SessionSnapshot = {
      currentItem: null,
      sessionName: '',
      unit: 'days' as const,
      revealed: false,
      round: 0,
      roster: [],
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    }
    const respond = vi.fn(() => snapshot)

    actions.answerSnapshotRequests(respond)
    const result = requestActionsByName.requestSnapshot!.handle?.(null, {
      peerId: 'peer-1',
    })

    expect(respond).toHaveBeenCalledTimes(1)
    expect(result).toBe(snapshot)
  })

  it('refuses every requestSnapshot pull once told to', () => {
    const { room, requestActionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    actions.refuseSnapshotRequests()

    expect(() =>
      requestActionsByName.requestSnapshot!.handle?.(null, { peerId: 'peer-1' }),
    ).toThrow('no snapshot to give')
  })

  it('refuses every incoming estimate once told to', () => {
    const { room, requestActionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    actions.refuseEstimates()

    expect(() =>
      requestActionsByName.submitEstimate!.handle?.(
        {
          itemId: 'item-1',
          estimate: { participantId: 'b', best: 1, likely: 2, worst: 3 },
        },
        { peerId: 'peer-1' },
      ),
    ).toThrow('takes no estimates')
  })

  it('sends a participant announce through the announce action', () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)

    actions.sendAnnounce({ participantId: 'p-1', name: 'Sam Rivera' })

    expect(actionsByName.announce!.send).toHaveBeenCalledWith({
      participantId: 'p-1',
      name: 'Sam Rivera',
    })
  })

  it('forwards a valid incoming announce, trimming the name, to subscribers', () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.onAnnounce(cb)

    actionsByName.announce!.deliver?.(
      { participantId: 'p-2', name: '  Jordan  ' },
      { peerId: 'peer-2' },
    )

    expect(cb).toHaveBeenCalledWith({ participantId: 'p-2', name: 'Jordan' }, 'peer-2')
  })

  it('drops incoming announces with an empty/blank/missing name or blank participantId', () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.onAnnounce(cb)

    actionsByName.announce!.deliver?.(
      { participantId: 'p-1', name: '   ' },
      { peerId: 'peer-1' },
    )
    actionsByName.announce!.deliver?.({ participantId: 'p-1' }, { peerId: 'peer-1' })
    actionsByName.announce!.deliver?.({ name: 'Sam' }, { peerId: 'peer-1' })
    actionsByName.announce!.deliver?.(
      { participantId: '', name: 'Sam' },
      { peerId: 'peer-1' },
    )
    actionsByName.announce!.deliver?.(
      { participantId: '   ', name: 'Sam' },
      { peerId: 'peer-1' },
    )

    expect(cb).not.toHaveBeenCalled()
  })

  it('truncates an over-long incoming announce name', () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.onAnnounce(cb)

    actionsByName.announce!.deliver?.(
      { participantId: 'p-1', name: 'x'.repeat(5000) },
      { peerId: 'peer-1' },
    )

    expect(cb).toHaveBeenCalledWith(
      { participantId: 'p-1', name: 'x'.repeat(MAX_ANNOUNCE_NAME_LENGTH) },
      'peer-1',
    )
  })

  it('drops a non-object incoming announce without throwing', () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.onAnnounce(cb)

    expect(() => {
      actionsByName.announce!.deliver?.(null, { peerId: 'peer-1' })
    }).not.toThrow()
    expect(cb).not.toHaveBeenCalled()
  })
})
