import { describe, expect, it, vi } from 'vitest'
import { createTypedActions, type ActionRoom } from './actions'
import { computeCI90, createEstimate } from '../../domain/estimate'
import type { SessionSnapshot } from '../../domain/types'
import {
  displayNameOf,
  participantIdOf,
  itemTitleOf,
  itemIdOf,
  sessionNameOf,
  roundNumberOf,
} from '../../domain/testFixtures'
import { FIRST_ROUND } from '../../domain/roundNumber'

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

const validEstimate = createEstimate({
  participantId: participantIdOf('a'),
  best: 1,
  likely: 2,
  worst: 3,
})
if (!validEstimate.ok) throw new Error('test fixture invalid')

describe('createTypedActions', () => {
  it('requests delivery of an estimate (with its item id) targeted at the given peer', async () => {
    const { room, requestActionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    requestActionsByName.submitEstimate!.request.mockResolvedValue({ ok: true })

    await actions.sendEstimate(
      itemIdOf('item-1'),
      validEstimate.value,
      roundNumberOf(2),
      'facilitator-peer',
    )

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
      actions.sendEstimate(
        itemIdOf('item-1'),
        validEstimate.value,
        roundNumberOf(2),
        'facilitator-peer',
      ),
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

  it.each([
    [
      'a bare estimate with no envelope',
      { participantId: 'b', best: 1, likely: 2, worst: 3 },
    ],
    [
      'an envelope without a round',
      {
        itemId: 'item-1',
        estimate: { participantId: 'b', best: 1, likely: 2, worst: 3 },
      },
    ],
    [
      'a round that is not a whole number',
      {
        itemId: 'item-1',
        round: Number.NaN,
        estimate: { participantId: 'b', best: 1, likely: 2, worst: 3 },
      },
    ],
    [
      'a negative round',
      {
        itemId: 'item-1',
        round: -1,
        estimate: { participantId: 'b', best: 1, likely: 2, worst: 3 },
      },
    ],
    [
      'a fractional round',
      {
        itemId: 'item-1',
        round: 1.5,
        estimate: { participantId: 'b', best: 1, likely: 2, worst: 3 },
      },
    ],
    [
      'an envelope with an empty item id',
      {
        itemId: '',
        round: 2,
        estimate: { participantId: 'b', best: 1, likely: 2, worst: 3 },
      },
    ],
    [
      'an envelope with a whitespace-only item id',
      {
        itemId: '   ',
        round: 2,
        estimate: { participantId: 'b', best: 1, likely: 2, worst: 3 },
      },
    ],
  ])('throws on %s instead of forwarding it', (_name, message) => {
    const { room, requestActionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.takeEstimates(cb)

    expect(() =>
      requestActionsByName.submitEstimate!.handle?.(message, { peerId: 'peer-1' }),
    ).toThrow()
    expect(cb).not.toHaveBeenCalled()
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
          round: 0,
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

  const item = {
    id: itemIdOf('item-1'),
    title: itemTitleOf('Retry queue'),
    description: 'exponential backoff',
  }

  it('sends a snapshot through the syncState action', () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const snapshot: SessionSnapshot = {
      currentItem: item,
      sessionName: sessionNameOf('Sprint 42'),
      unit: 'weeks' as const,
      revealed: false,
      round: roundNumberOf(3),
      roster: [
        { participantId: participantIdOf('a'), submitted: false, connected: true },
      ],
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
      sessionName: sessionNameOf('Sprint'),
      unit: 'days',
      revealed: false,
      round: FIRST_ROUND,
      roster: [],
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    })
    actions.sendAnnounce({
      participantId: participantIdOf('p-1'),
      name: displayNameOf('Sam'),
    })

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
        sessionName: null,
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
        sessionName: null,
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

  it('reads an incoming snapshot with a missing or non-number round as the first round', () => {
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

  it.each([-1, 1.5, Number.NaN])(
    'reads an incoming snapshot with the invalid round %d as the first round',
    (round) => {
      const { room, actionsByName } = makeFakeRoom()
      const actions = createTypedActions(room)
      const cb = vi.fn()
      actions.onSyncState(cb)

      actionsByName.syncState!.deliver?.(
        { currentItem: item, unit: 'days', round, submissions: [], finalizedItemIds: [] },
        { peerId: 'peer-1' },
      )

      expect(cb).toHaveBeenCalledWith(expect.objectContaining({ round: 0 }), 'peer-1')
    },
  )

  it('keeps the round of an incoming snapshot', () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.onSyncState(cb)

    actionsByName.syncState!.deliver?.(
      {
        currentItem: item,
        unit: 'days',
        round: 2,
        submissions: [],
        finalizedItemIds: [],
      },
      { peerId: 'peer-1' },
    )

    expect(cb).toHaveBeenCalledWith(expect.objectContaining({ round: 2 }), 'peer-1')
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

  it('drops an incoming snapshot whose currentItem has a blank title', () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.onSyncState(cb)

    actionsByName.syncState!.deliver?.(
      {
        currentItem: { id: 'item-1', title: '   ', description: '' },
        submissions: [],
        finalizedItemIds: [],
      },
      { peerId: 'peer-1' },
    )

    expect(cb).not.toHaveBeenCalled()
  })

  it('drops an incoming snapshot whose currentItem has a blank id', () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.onSyncState(cb)

    actionsByName.syncState!.deliver?.(
      {
        currentItem: { id: '  ', title: 'Login', description: '' },
        submissions: [],
        finalizedItemIds: [],
      },
      { peerId: 'peer-1' },
    )

    expect(cb).not.toHaveBeenCalled()
  })

  it('drops a blank finalized item id on its own, keeping the snapshot', () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.onSyncState(cb)

    actionsByName.syncState!.deliver?.(
      { currentItem: null, submissions: [], finalizedItemIds: ['item-1', ' ', 'item-2'] },
      { peerId: 'peer-1' },
    )

    expect(cb).toHaveBeenCalledTimes(1)
    expect(cb.mock.calls[0]?.[0].finalizedItemIds).toEqual(['item-1', 'item-2'])
  })

  it.each([
    ['a blank name, as none', '   '],
    ['an over-long name, cut', 'x'.repeat(100)],
  ])('takes the name of a snapshot with %s', (_case, sessionName) => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.onSyncState(cb)

    actionsByName.syncState!.deliver?.(
      { currentItem: null, submissions: [], finalizedItemIds: [], sessionName },
      { peerId: 'peer-1' },
    )

    expect(cb).toHaveBeenCalledTimes(1)
    expect(cb.mock.calls[0]?.[0].sessionName).toBe(
      sessionName.trim() ? 'x'.repeat(80) : null,
    )
  })

  it("trims the title of an incoming snapshot's currentItem", () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.onSyncState(cb)

    actionsByName.syncState!.deliver?.(
      {
        currentItem: { id: 'item-1', title: '  Login  ', description: '' },
        submissions: [],
        finalizedItemIds: [],
      },
      { peerId: 'peer-1' },
    )

    expect(cb).toHaveBeenCalledTimes(1)
    expect(cb.mock.calls[0]?.[0].currentItem).toEqual({
      id: 'item-1',
      title: 'Login',
      description: '',
    })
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
        sessionName: null,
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
        sessionName: null,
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
        sessionName: null,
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
      sessionName: sessionNameOf('Sprint'),
      unit: 'days' as const,
      revealed: false,
      round: FIRST_ROUND,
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
      sessionName: sessionNameOf('Sprint'),
      unit: 'days' as const,
      revealed: false,
      round: FIRST_ROUND,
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

    actions.sendAnnounce({
      participantId: participantIdOf('p-1'),
      name: displayNameOf('Sam Rivera'),
    })

    expect(actionsByName.announce!.send).toHaveBeenCalledWith({
      participantId: participantIdOf('p-1'),
      name: 'Sam Rivera',
    })
  })

  it('forwards a valid incoming announce to subscribers', () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.onAnnounce(cb)

    actionsByName.announce!.deliver?.(
      { participantId: 'p-2', name: 'Jordan' },
      { peerId: 'peer-2' },
    )

    expect(cb).toHaveBeenCalledTimes(1)
    expect(cb).toHaveBeenCalledWith({ participantId: 'p-2', name: 'Jordan' }, 'peer-2')
  })

  it('drops an incoming announce the wire parser refuses', () => {
    const { room, actionsByName } = makeFakeRoom()
    const actions = createTypedActions(room)
    const cb = vi.fn()
    actions.onAnnounce(cb)

    actionsByName.announce!.deliver?.(
      { participantId: 'p-1', name: '   ' },
      { peerId: 'peer-1' },
    )

    expect(cb).not.toHaveBeenCalled()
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
