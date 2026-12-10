// Test support for the live link and the two role components: one fake session
// that serves both roles, a way to seed the three stores, and the wiring under
// test. A `.testKit.ts` file may be imported by test files only
// (dependency-cruiser `test-kit-only-in-tests`).
import { sessionNameOf } from '../../domain/testFixtures'
import type { SessionName } from '../../domain/sessionName'
import type { ItemId } from '../../domain/itemId'
import { vi } from 'vitest'
import type { EstimationUnit } from '../../domain/estimate'
import type { Item, LiveRound } from '../../domain/types'
import type { DiagnosticEvent } from '../../domain/diagnosis/types'
import type { DiagnosticsLog } from '../ports/outbound/diagnosticsLog'
import type { ConnectionState, JoinSession } from '../ports/outbound/networkTransport'
import {
  useConnectionStore,
  type ConnectionState as ConnectionFieldsState,
} from '../stores/connection'
import { useFacilitatorRoundStore } from '../stores/facilitatorRound'
import { useParticipantRoundStore } from '../stores/participantRound'
import { useSessionStore } from '../stores/session'
import type { FacilitatorRole } from './facilitatorRole'
import type { LiveLink } from './liveLink'
import { createLiveSessionApi } from './liveSessionApi'
import type { ParticipantRole } from './participantRole'

type SessionPatch = Partial<{
  sessionName: SessionName
  unit: EstimationUnit
  items: Item[]
  activeItemId: ItemId | null
}>
type ConnectionPatch = Partial<ConnectionFieldsState>
type RoundPatch = Partial<{ liveRound: LiveRound | null }>

const SESSION_KEYS: (keyof SessionPatch)[] = [
  'sessionName',
  'unit',
  'items',
  'activeItemId',
]
const CONNECTION_KEYS: (keyof ConnectionPatch)[] = [
  'mode',
  'role',
  'sessionCode',
  'myName',
  'participantId',
  'connectionStatus',
  'hasEverConnected',
  'peerCount',
  'participantNames',
]

/** Dispatches a combined patch to whichever of the three stores owns each
 *  field (ADR-005). */
export function setSessionState(patch: SessionPatch & ConnectionPatch & RoundPatch) {
  const session: SessionPatch = {}
  const connection: ConnectionPatch = {}
  const round: RoundPatch = {}
  for (const [key, value] of Object.entries(patch)) {
    if ((SESSION_KEYS as string[]).includes(key)) {
      ;(session as Record<string, unknown>)[key] = value
    } else if ((CONNECTION_KEYS as string[]).includes(key)) {
      ;(connection as Record<string, unknown>)[key] = value
    } else {
      ;(round as Record<string, unknown>)[key] = value
    }
  }
  if (Object.keys(session).length > 0) useSessionStore.setState(session)
  if (Object.keys(connection).length > 0) useConnectionStore.setState(connection)
  if (Object.keys(round).length > 0) useParticipantRoundStore.setState(round)
}

let listener: ((state: ConnectionState) => void) | null = null
let current: ConnectionState = { status: 'connecting', peerIds: [] }
const handlers: Record<string, Set<(...args: never[]) => void>> = {}
let requestSnapshotResponder: (() => unknown) | null = null
let facilitatorPresent = false
const capture = (name: string) => (cb: (...args: never[]) => void) => {
  handlers[name] ??= new Set()
  handlers[name].add(cb)
  return () => {
    handlers[name]?.delete(cb)
  }
}

/** One fake serves both roles: it has every operation of the facilitator's and
 *  the participant's session, and records which ones were used. */
export const fakeSession = {
  getConnectionState: () => current,
  onConnectionStateChange: vi.fn((cb: (state: ConnectionState) => void) => {
    listener = cb
    return () => {
      listener = null
    }
  }),
  onAnnounce: vi.fn(capture('announce')),
  onPeerJoin: vi.fn(capture('peerJoin')),
  onPeerLeave: vi.fn(capture('peerLeave')),
  sendAnnounce: vi.fn(),
  leave: vi.fn(),
  // The facilitator's session.
  onEstimate: vi.fn(capture('estimate')),
  onSnapshotRequest: vi.fn((cb: () => unknown) => {
    requestSnapshotResponder = cb
    return () => {
      requestSnapshotResponder = null
    }
  }),
  sendSnapshot: vi.fn(),
  // The participant's session.
  hasFacilitator: () => facilitatorPresent,
  onFacilitatorChange: vi.fn(capture('facilitatorChange')),
  onFacilitatorSnapshot: vi.fn(capture('facilitatorSnapshot')),
  sendEstimate: vi.fn((_itemId: string, _estimate: unknown, _round: number) =>
    Promise.resolve(),
  ),
  requestSnapshot: vi.fn(() => Promise.resolve(requestSnapshotResponder?.())),
}

/** Reports a new link state, as the connection tracker would. */
export function emitState(state: ConnectionState) {
  current = state
  listener?.(state)
}

/** Fires every handler subscribed to `name` on the fake session. */
export function emit(name: string, ...args: unknown[]) {
  for (const handler of handlers[name] ?? []) handler(...(args as never[]))
}

/** What the participant's session does when it finds or loses the
 *  facilitator's peer. Without `notify`, only the state changes. */
export function setFacilitator(present: boolean, notify = true) {
  facilitatorPresent = present
  if (notify) emit('facilitatorChange', present)
}

export const joinSessionMock = {
  asFacilitator: vi.fn(() => fakeSession),
  asParticipant: vi.fn(() => fakeSession),
}

/** Drains the promise chains the roles kick off (snapshot pull, resend) by
 *  yielding one macrotask, which runs every queued microtask first. A fixed
 *  number of `await Promise.resolve()` ticks would let a negative assertion pass
 *  vacuously if a chain ever grew longer than the count. */
export async function flushMicrotasks() {
  if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(0)
  else await new Promise<void>((resolve) => setTimeout(resolve, 0))
}

/** What the live link recorded in the connection diagnosis. */
export const recorded: DiagnosticEvent[] = []
const diagnostics: DiagnosticsLog = {
  record: (event) => {
    recorded.push(event)
  },
  read: () => ({ available: true, entries: [], userAgent: '' }),
  clear: () => {},
}

export interface LiveSessionUnderTest {
  link: Pick<LiveLink, 'reopen' | 'leave' | 'dispose'>
  facilitator: FacilitatorRole
  participant: ParticipantRole
}

/** Resets the fake session and the stores, and wires a fresh live link with
 *  both roles on top of it. */
export function setUpLiveSession(): LiveSessionUnderTest {
  recorded.length = 0
  const { api, dispose } = createLiveSessionApi({
    joinSession: joinSessionMock as unknown as JoinSession,
    diagnostics,
  })
  joinSessionMock.asFacilitator.mockClear()
  joinSessionMock.asParticipant.mockClear()
  for (const mock of Object.values(fakeSession)) {
    if (vi.isMockFunction(mock)) mock.mockClear()
  }
  fakeSession.sendEstimate.mockImplementation(() => Promise.resolve())
  setFacilitator(false, false)
  emitState({ status: 'connecting', peerIds: [] })
  setSessionState({
    connectionStatus: 'idle',
    peerCount: 0,
    mode: 'manual',
    role: 'facilitator',
    sessionCode: null,
    myName: null,
    participantId: null,
    sessionName: sessionNameOf('Sprint'),
    items: [],
    activeItemId: null,
    liveRound: null,
    participantNames: {},
  })
  useFacilitatorRoundStore.getState().clear()
  return {
    link: { ...api.link, dispose },
    facilitator: api.facilitator,
    participant: api.participant,
  }
}
