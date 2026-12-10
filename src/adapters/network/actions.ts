import { createSessionName, type SessionName } from '../../domain/sessionName'
import { createItemId, type ItemId } from '../../domain/itemId'
import { createItemTitle } from '../../domain/itemTitle'
import { createParticipantId } from '../../domain/participantId'
import type { Estimate, Result } from '../../domain/estimate'
import type { ParticipantAnnounce } from '../../domain/types'
import { roundReveal } from '../../domain/round'
import {
  createRoundNumber,
  FIRST_ROUND,
  type RoundNumber,
} from '../../domain/roundNumber'
import {
  parseWireAnnounce,
  parseWireEstimate,
  parseWireFinalResult,
  parseWireUnit,
} from './wireParse'
import type { RosterEntry, SessionSnapshot, SnapshotItem } from '../../domain/types'

/** A participant's estimate plus the item it belongs to. The item id keeps a
 *  straggler (or peer-join re-broadcast) submission for a just-finalized item
 *  from being recorded against whatever item became active next. */
interface EstimateMessage {
  itemId: ItemId
  round: RoundNumber
  estimate: Estimate
}

/** The facilitator's reply to a `submitEstimate` request — its only purpose is
 *  failure attribution (a typed `error.kind` on rejection), not speed: the
 *  roster broadcast travels the same two hops and is what a participant's
 *  delivery actually converges on (ADR-003, "Acknowledged submissions"). */
interface EstimateAck {
  ok: true
}

type Unsubscribe = () => void

interface MessageAction<T> {
  send: (data: T, options?: { target?: string }) => Promise<void>
  onMessage(handler: (data: unknown, context: { peerId: string }) => void): Unsubscribe
}

interface RequestAction<TReq, TRes> {
  request: (data: TReq, options: { target: string; timeoutMs?: number }) => Promise<TRes>
  /** One handler per action at a time: Trystero refuses a second one while
   *  the first is subscribed. */
  onRequest(
    handler: (data: TReq, context: { peerId: string }) => TRes | Promise<TRes>,
  ): Unsubscribe
}

/** The minimal slice of Trystero's Room this module needs, so tests can supply
 *  a fake room without implementing Room's full media/streaming surface.
 *  Overloaded like Trystero's real `makeAction`: a `{ kind: 'request' }`
 *  config yields a request/response action instead of a one-way message one. */
export interface ActionRoom {
  makeAction<T>(name: string): MessageAction<T>
  makeAction<TReq, TRes>(
    name: string,
    config: { kind: 'request' },
  ): RequestAction<TReq, TRes>
}

export interface TypedActions {
  /** Always targeted at the facilitator's peerId — never broadcasts to the mesh,
   *  which is what keeps a participant's estimate off every other peer's wire
   *  (ADR-003, "Single owner"). A request, not a fire-and-forget send: resolves
   *  once the facilitator acknowledges receipt, or rejects with a Trystero
   *  request error (its `ActionError`, `error.kind`: `timeout` | `disconnected` |
   *  `aborted` | `rejected`) that the caller applies the shared kind-driven retry
   *  policy to (ADR-003, "Acknowledged submissions"). */
  sendEstimate(
    itemId: ItemId,
    estimate: Estimate,
    round: RoundNumber,
    target: string,
  ): Promise<void>
  sendSyncState(snapshot: SessionSnapshot): void
  sendAnnounce(announce: ParticipantAnnounce): void
  /** A peer that just (re)connected pulls the facilitator's current snapshot
   *  itself, rather than waiting on the facilitator's peer-join handler to
   *  push one (ADR-003, "Snapshot delivery: pull on arrival"). */
  requestSnapshot(targetPeerId: string): Promise<SessionSnapshot>
  onSyncState(cb: (snapshot: SessionSnapshot, peerId: string) => void): Unsubscribe
  onAnnounce(cb: (announce: ParticipantAnnounce, peerId: string) => void): Unsubscribe
  /** Take incoming estimates: parse each one, hand a valid one to `take` and
   *  acknowledge it; a malformed one rejects the sender's request. The role's
   *  session installs this or `refuseEstimates`; the actions install neither. */
  takeEstimates(take: (estimate: IncomingEstimate) => void): void
  /** Refuse every incoming estimate, so its sender fails at once. */
  refuseEstimates(): void
  /** Answer each incoming `requestSnapshot` pull with what `answer` returns. */
  answerSnapshotRequests(answer: () => SessionSnapshot): void
  /** Refuse every incoming `requestSnapshot` pull, so its sender fails at once
   *  instead of waiting out the timeout. */
  refuseSnapshotRequests(): void
}

/** A valid incoming estimate, with the item and round it was sent for and the
 *  peer it came from. */
export interface IncomingEstimate {
  itemId: ItemId
  estimate: Estimate
  peerId: string
  round: RoundNumber
}

function createSubscribable<T extends unknown[]>() {
  const listeners = new Set<(...args: T) => void>()
  return {
    subscribe(cb: (...args: T) => void): Unsubscribe {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    notify(...args: T) {
      for (const listener of listeners) listener(...args)
    },
  }
}

/** Every submission is validated through parseWireEstimate() before being kept,
 *  so snapshot payloads pass the same boundary check as a single peer message. */
function sanitizeSubmissions(submissions: unknown): Estimate[] {
  if (!Array.isArray(submissions)) return []
  const sanitized: Estimate[] = []
  for (const submission of submissions) {
    const result = parseWireEstimate(submission)
    if (result.ok) {
      sanitized.push(result.value)
    } else {
      console.warn('Dropping malformed estimate in incoming snapshot:', result.error)
    }
  }
  return sanitized
}

function isValidRosterEntry(value: unknown): value is RosterEntry {
  if (typeof value !== 'object' || value === null) return false
  const entry = value as Record<string, unknown>
  return (
    typeof entry.participantId === 'string' &&
    createParticipantId(entry.participantId).ok &&
    typeof entry.submitted === 'boolean' &&
    typeof entry.connected === 'boolean'
  )
}

/** Same tolerance as `sanitizeSubmissions`: an older/newer build's malformed
 *  or missing roster shouldn't drop the whole snapshot — just that entry. */
function sanitizeRoster(roster: unknown): RosterEntry[] {
  if (!Array.isArray(roster)) return []
  return roster.filter(isValidRosterEntry)
}

/** Same tolerance as `sanitizeRoster`: a blank id is dropped on its own. */
function sanitizeItemIds(ids: string[]): ItemId[] {
  return ids.flatMap((raw) => {
    const id = createItemId(raw)
    return id.ok ? [id.value] : []
  })
}

function parseSnapshotItem(value: unknown): SnapshotItem | null {
  if (typeof value !== 'object' || value === null) return null
  const { id, title, description } = value as Record<string, unknown>
  if (typeof id !== 'string' || typeof title !== 'string') return null
  if (typeof description !== 'string') return null
  const itemId = createItemId(id)
  const itemTitle = createItemTitle(title)
  if (!itemId.ok || !itemTitle.ok) return null
  return { id: itemId.value, title: itemTitle.value, description }
}

/** A snapshot payload before parsing: only `finalizedItemIds` is vouched for. */
type RawSnapshot = Record<string, unknown> & { finalizedItemIds: string[] }

function isValidSnapshotShape(data: unknown): data is RawSnapshot {
  if (typeof data !== 'object' || data === null) return false
  const { finalizedItemIds } = data as Record<string, unknown>
  return (
    Array.isArray(finalizedItemIds) &&
    finalizedItemIds.every((id) => typeof id === 'string')
  )
}

function parseEstimateMessage(data: unknown): Result<Omit<IncomingEstimate, 'peerId'>> {
  if (typeof data !== 'object' || data === null)
    return { ok: false, error: 'not an object' }
  const message = data as Record<string, unknown>
  const itemId = typeof message.itemId === 'string' ? createItemId(message.itemId) : null
  if (!itemId?.ok) return { ok: false, error: 'blank item id' }
  const round =
    typeof message.round === 'number' ? createRoundNumber(message.round) : null
  if (!round?.ok) return { ok: false, error: 'no whole-number round' }
  const estimate = parseWireEstimate(message.estimate)
  if (!estimate.ok) return { ok: false, error: estimate.error }
  return {
    ok: true,
    value: {
      itemId: itemId.value,
      round: round.value,
      estimate: estimate.value,
    },
  }
}

function parseSnapshotRound(raw: unknown): RoundNumber {
  const round = typeof raw === 'number' ? createRoundNumber(raw) : null
  return round?.ok ? round.value : FIRST_ROUND
}

/** An older facilitator build may send no name, or a blank one. */
function parseSessionName(raw: unknown): SessionName | null {
  if (typeof raw !== 'string') return null
  const name = createSessionName(raw)
  return name.ok ? name.value : null
}

/** Shared by the `syncState` push (`onMessage`) and the `requestSnapshot` pull
 *  (the resolved response) — a peer's answer is just as untrusted as a broadcast,
 *  so both paths get the same shape check and per-field tolerance/sanitization. */
function parseSnapshot(data: unknown): SessionSnapshot | null {
  if (!isValidSnapshotShape(data)) return null
  const currentItem =
    data.currentItem === null ? null : parseSnapshotItem(data.currentItem)
  if (data.currentItem !== null && currentItem === null) return null
  return {
    currentItem,
    sessionName: parseSessionName(data.sessionName),
    // Tolerate a missing/unknown unit (e.g. a facilitator on an older build
    // mid-deploy) rather than dropping the whole snapshot — fall back to the
    // store default so the participant still gets the round.
    unit: parseWireUnit(data.unit, 'days'),
    // Same tolerance for `revealed` (older builds omit it): default to false.
    ...roundReveal(data.revealed === true, sanitizeSubmissions(data.submissions)),
    // Same tolerance for `round` (older builds omit it): an invalid or missing
    // one reads as the first round.
    round: parseSnapshotRound(data.round),
    roster: sanitizeRoster(data.roster),
    finalizedItemIds: sanitizeItemIds(data.finalizedItemIds),
    // Tolerate a missing or invalid final result (older builds omit it): none,
    // so the participant falls back to the round view it had before.
    finalResult: parseWireFinalResult(data.finalResult),
  }
}

/** Sends to every peer, best effort: a broadcast that fails (the room was
 *  left, say) is dropped rather than left as an unhandled rejection. Nothing
 *  rests on one broadcast arriving: a peer pulls the snapshot itself, and
 *  everyone announces again on every peer join (ADR-003). */
function broadcast<T>(action: MessageAction<T>, data: T): void {
  action.send(data).catch(() => {})
}

export function createTypedActions(room: ActionRoom): TypedActions {
  const submitEstimateAction = room.makeAction<EstimateMessage, EstimateAck>(
    'submitEstimate',
    { kind: 'request' },
  )
  const syncStateAction = room.makeAction<SessionSnapshot>('syncState')
  const announceAction = room.makeAction<ParticipantAnnounce>('announce')
  const requestSnapshotAction = room.makeAction<null, SessionSnapshot>(
    'requestSnapshot',
    { kind: 'request' },
  )

  const syncStateSubscribable = createSubscribable<[SessionSnapshot, string]>()
  const announceSubscribable = createSubscribable<[ParticipantAnnounce, string]>()

  syncStateAction.onMessage((data, { peerId }) => {
    const snapshot = parseSnapshot(data)
    if (!snapshot) {
      console.warn('Dropping malformed incoming snapshot')
      return
    }
    syncStateSubscribable.notify(snapshot, peerId)
  })

  announceAction.onMessage((data, { peerId }) => {
    const announce = parseWireAnnounce(data)
    if (!announce) {
      console.warn('Dropping malformed incoming announce payload')
      return
    }
    announceSubscribable.notify(announce, peerId)
  })

  return {
    // 800ms keeps three attempts plus backoff inside Trystero's 5 s ICE
    // teardown (ADR-003, "Acknowledged submissions").
    sendEstimate: (itemId, estimate, round, target) =>
      submitEstimateAction
        .request({ itemId, estimate, round }, { target, timeoutMs: 800 })
        .then(() => {}),
    sendSyncState: (snapshot) => broadcast(syncStateAction, snapshot),
    sendAnnounce: (announce) => broadcast(announceAction, announce),
    requestSnapshot: (targetPeerId) =>
      requestSnapshotAction
        // Kept in the same budget as sendEstimate, for the same reason.
        .request(null, { target: targetPeerId, timeoutMs: 800 })
        .then((data) => {
          const snapshot = parseSnapshot(data)
          if (!snapshot)
            throw new Error('Malformed snapshot received from requestSnapshot')
          return snapshot
        }),
    onSyncState: syncStateSubscribable.subscribe,
    onAnnounce: announceSubscribable.subscribe,
    takeEstimates: (take) => {
      submitEstimateAction.onRequest((data, { peerId }) => {
        const result = parseEstimateMessage(data)
        if (!result.ok) {
          // Thrown, it rejects back to the sender instead of vanishing unseen.
          throw new Error(`Malformed incoming estimate: ${result.error}`)
        }
        take({ ...result.value, peerId })
        return { ok: true }
      })
    },
    refuseEstimates: () => {
      submitEstimateAction.onRequest(() => {
        throw new Error('This peer takes no estimates')
      })
    },
    answerSnapshotRequests: (answer) => {
      requestSnapshotAction.onRequest(() => answer())
    },
    refuseSnapshotRequests: () => {
      requestSnapshotAction.onRequest(() => {
        throw new Error('This peer has no snapshot to give')
      })
    },
  }
}
