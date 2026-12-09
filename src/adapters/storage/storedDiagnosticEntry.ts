import {
  createAttemptNumber,
  type AttemptNumber,
} from '../../domain/diagnosis/attemptNumber'
import { candidateKind } from '../../domain/diagnosis/candidates'
import {
  iceConnectionStateOf,
  peerConnectionStateOf,
} from '../../domain/diagnosis/connectionStates'
import { createShortPeerId, type ShortPeerId } from '../../domain/diagnosis/peerIds'
import type { TabId } from '../../domain/diagnosis/tabId'
import {
  CANDIDATE_SIDES,
  type CandidateKind,
  type DiagnosticEntry,
  type DiagnosticEvent,
} from '../../domain/diagnosis/types'
import { parseSessionCode, type SessionCode } from '../../domain/sessionCode'
import { createIsoTimestamp } from '../../domain/timestamps'
import { LIVE_CONNECTION_STATUSES, SESSION_ROLES } from '../../domain/types'

type Fields = Record<string, unknown>

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const oneOf = <T extends string>(values: readonly T[], value: unknown): T | null =>
  values.find((known) => known === value) ?? null

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null)

function attemptOf(value: unknown): AttemptNumber | null {
  if (typeof value !== 'number') return null
  const attempt = createAttemptNumber(value)
  return attempt.ok ? attempt.value : null
}

function peerOf(value: unknown): ShortPeerId | null {
  if (typeof value !== 'string') return null
  const peer = createShortPeerId(value)
  return peer.ok ? peer.value : null
}

function sessionCodeOf(value: unknown): SessionCode | null {
  if (typeof value !== 'string') return null
  const code = parseSessionCode(value)
  return code.ok ? code.value : null
}

function optionalPeer(value: unknown): { peer?: ShortPeerId } | null {
  if (value === undefined) return {}
  const peer = peerOf(value)
  return peer ? { peer } : null
}

function kindOf(value: unknown): CandidateKind | null {
  return isFields(value) ? candidateKind(value['type'], value['protocol']) : null
}

function candidatesOf(value: unknown): CandidateKind[] | null {
  if (!Array.isArray(value)) return null
  const kinds = value.map(kindOf)
  return kinds.every((kind) => kind !== null) ? kinds : null
}

/** The event a stored entry records, or null if a field it needs is missing or
 *  not one this app writes. */
function eventOf(fields: Fields): DiagnosticEvent | null {
  switch (fields['kind']) {
    case 'session-start': {
      const sessionCode = sessionCodeOf(fields['sessionCode'])
      const role = oneOf(SESSION_ROLES, fields['role'])
      return sessionCode && role ? { kind: 'session-start', sessionCode, role } : null
    }
    case 'status': {
      const status = oneOf(LIVE_CONNECTION_STATUSES, fields['status'])
      return status ? { kind: 'status', status } : null
    }
    case 'peer-join':
    case 'peer-leave': {
      const peer = peerOf(fields['peer'])
      return peer ? { kind: fields['kind'], peer } : null
    }
    case 'join-error': {
      const error = text(fields['error'])
      const peer = optionalPeer(fields['peer'])
      return error !== null && peer ? { kind: 'join-error', error, ...peer } : null
    }
    case 'room-error': {
      const code = text(fields['code'])
      const peer = optionalPeer(fields['peer'])
      return code !== null && peer ? { kind: 'room-error', code, ...peer } : null
    }
    case 'rtc-candidates': {
      const attempt = attemptOf(fields['attempt'])
      const side = oneOf(CANDIDATE_SIDES, fields['side'])
      const candidates = candidatesOf(fields['candidates'])
      return attempt && side && candidates
        ? { kind: 'rtc-candidates', attempt, side, candidates }
        : null
    }
    case 'rtc-state': {
      const attempt = attemptOf(fields['attempt'])
      const connectionState = text(fields['connectionState'])
      const iceConnectionState = text(fields['iceConnectionState'])
      return attempt && connectionState !== null && iceConnectionState !== null
        ? {
            kind: 'rtc-state',
            attempt,
            connectionState: peerConnectionStateOf(connectionState),
            iceConnectionState: iceConnectionStateOf(iceConnectionState),
          }
        : null
    }
    case 'rtc-selected': {
      const attempt = attemptOf(fields['attempt'])
      const local = kindOf(fields['local'])
      const remote = kindOf(fields['remote'])
      return attempt && local && remote
        ? { kind: 'rtc-selected', attempt, local, remote }
        : null
    }
    default:
      return null
  }
}

/** A value read back from storage as a diagnosis entry of `tab`, or null when
 *  it isn't one this app writes. The tab comes from the key the entry was
 *  stored under, which only that tab writes, so a stored `tab` is ignored. */
export function parseStoredEntry(raw: unknown, tab: TabId): DiagnosticEntry | null {
  if (!isFields(raw)) return null
  const at = createIsoTimestamp(text(raw['at']) ?? '')
  const event = eventOf(raw)
  return at.ok && event ? { ...event, at: at.value, tab } : null
}
