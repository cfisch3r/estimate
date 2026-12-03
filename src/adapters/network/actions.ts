import type { Estimate } from '../../domain/estimate'
import type { ParticipantAnnounce } from '../../domain/types'
import { parseWireEstimate, parseWireFinalResult, parseWireUnit } from './wireParse'
import type { RosterEntry, SessionSnapshot, SnapshotItem } from '../../domain/types'

/** A participant's estimate plus the item it belongs to. The item id keeps a
 *  straggler (or peer-join re-broadcast) submission for a just-finalized item
 *  from being recorded against whatever item became active next. */
interface EstimateMessage {
  itemId: string
  /** The round this submission was made for. A missing value (older build, or a
   *  bare pre-#8 estimate) bypasses the facilitator's round check rather than
   *  being treated as a mismatch — see `unwrapEstimateMessage`. */
  round?: number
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
    itemId: string,
    estimate: Estimate,
    round: number,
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
  itemId: string
  estimate: Estimate
  peerId: string
  round: number | undefined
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

/** Every submission is validated through parseWireEstimate() before being kept —
 *  this is the "M5 must call createEstimate() on every incoming peer message"
 *  boundary check from the architecture doc, applied to snapshot payloads too. */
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
    entry.participantId.length > 0 &&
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

function isValidSnapshotItem(value: unknown): value is SnapshotItem {
  if (typeof value !== 'object' || value === null) return false
  const item = value as Record<string, unknown>
  return (
    typeof item.id === 'string' &&
    typeof item.title === 'string' &&
    typeof item.description === 'string'
  )
}

/** A generous upper bound on a display name — long enough for any real name,
 *  short enough that a hostile peer can't bloat every client's store / reveal
 *  list with a multi-megabyte string. Inbound names are truncated to this. */
export const MAX_ANNOUNCE_NAME_LENGTH = 80

function isValidAnnounce(data: unknown): data is ParticipantAnnounce {
  if (typeof data !== 'object' || data === null) return false
  const announce = data as Record<string, unknown>
  return (
    typeof announce.participantId === 'string' &&
    // Match createEstimate()'s participantId check, so an announce can only ever
    // key an entry that a real submission could also key.
    announce.participantId.trim().length > 0 &&
    typeof announce.name === 'string' &&
    announce.name.trim().length > 0
  )
}

function isValidSnapshotShape(data: unknown): data is SessionSnapshot {
  if (typeof data !== 'object' || data === null) return false
  const snapshot = data as Record<string, unknown>
  return (
    (snapshot.currentItem === null || isValidSnapshotItem(snapshot.currentItem)) &&
    Array.isArray(snapshot.finalizedItemIds) &&
    snapshot.finalizedItemIds.every((id) => typeof id === 'string')
  )
}

/** The inbound estimate message: `{ itemId, estimate }`. The estimate itself is
 *  re-validated separately through `parseWireEstimate`; this only checks the
 *  envelope. */
function hasEstimateEnvelope(
  data: unknown,
): data is { itemId: string; estimate: unknown; round?: unknown } {
  if (typeof data !== 'object' || data === null) return false
  const message = data as Record<string, unknown>
  return typeof message.itemId === 'string' && message.itemId.length > 0
}

/** An older build (issue #7, already on `main`) sends the bare `Estimate` with no
 *  `{ itemId }` envelope. Same mid-deploy tolerance the `syncState` handler gives
 *  `unit` / `revealed`: unwrap it and surface an empty `itemId`, which the store
 *  treats as "the current round" — the pre-#8 behaviour. A missing/non-number
 *  `round` surfaces as `undefined`, which the facilitator's round check treats
 *  as "no round to compare" rather than a mismatch. */
function unwrapEstimateMessage(data: unknown): {
  itemId: string
  payload: unknown
  round: number | undefined
} {
  return hasEstimateEnvelope(data)
    ? {
        itemId: data.itemId,
        payload: data.estimate,
        round: typeof data.round === 'number' ? data.round : undefined,
      }
    : { itemId: '', payload: data, round: undefined }
}

/** Shared by the `syncState` push (`onMessage`) and the `requestSnapshot` pull
 *  (the resolved response) — a peer's answer is just as untrusted as a broadcast,
 *  so both paths get the same shape check and per-field tolerance/sanitization. */
function parseSnapshot(data: unknown): SessionSnapshot | null {
  if (!isValidSnapshotShape(data)) return null
  return {
    currentItem: data.currentItem,
    // Tolerate a missing sessionName (older facilitator build): fall back to ''
    // so the participant kicker's own fallback (join code alone) kicks in.
    sessionName: typeof data.sessionName === 'string' ? data.sessionName : '',
    // Tolerate a missing/unknown unit (e.g. a facilitator on an older build
    // mid-deploy) rather than dropping the whole snapshot — fall back to the
    // store default so the participant still gets the round.
    unit: parseWireUnit(data.unit, 'days'),
    // Same tolerance for `revealed` (older builds omit it): default to false.
    revealed: data.revealed === true,
    // Same tolerance for `round` (older builds omit it): default to 0.
    round: typeof data.round === 'number' ? data.round : 0,
    roster: sanitizeRoster(data.roster),
    submissions: sanitizeSubmissions(data.submissions),
    finalizedItemIds: data.finalizedItemIds,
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
    if (!isValidAnnounce(data)) {
      console.warn('Dropping malformed incoming announce payload')
      return
    }
    announceSubscribable.notify(
      {
        participantId: data.participantId,
        name: data.name.trim().slice(0, MAX_ANNOUNCE_NAME_LENGTH),
      },
      peerId,
    )
  })

  return {
    // 800ms, not 1000ms: worst case is 3 attempts plus 500ms/1500ms backoff
    // (ADR-003, "Acknowledged submissions") — at 1000ms/attempt that's exactly
    // Trystero's 5s ICE-teardown window with no margin for the network latency
    // each attempt still has to spend before it can time out at all.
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
        const { itemId, payload, round } = unwrapEstimateMessage(data)
        const result = parseWireEstimate(payload)
        if (!result.ok) {
          // Thrown from onRequest, this becomes the sender's rejection (a generic/
          // "rejected" kind) rather than a silently dropped message — our own
          // outbound requests are always well-formed same-version traffic, so this
          // only ever fires on a real bug, and surfacing it beats a submission that
          // vanishes with no failure the sender can see.
          throw new Error(`Malformed incoming estimate: ${result.error}`)
        }
        take({ itemId, estimate: result.value, peerId, round })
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
