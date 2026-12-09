import type { DisplayName } from './displayName'
import type { Result } from './result'

declare const ParticipantIdBrand: unique symbol

/** Who an estimate, an announce or a roster row belongs to. The brand is
 *  compile-time only, so it stays a plain string on the wire. */
export type ParticipantId = string & { readonly [ParticipantIdBrand]: true }

/** Never trims: an id is a key that must match across estimates, announces and
 *  roster rows exactly as it was sent. */
export function createParticipantId(raw: string): Result<ParticipantId, 'blank'> {
  if (raw.trim().length === 0) return { ok: false, error: 'blank' }
  return { ok: true, value: raw as ParticipantId }
}

/** The name each participant announced, by participant id. */
export type ParticipantNames = Readonly<Record<ParticipantId, DisplayName>>

/** The ids a name map is keyed by; `Object.keys` can only type them as strings. */
export function participantIdsOf(names: ParticipantNames): ParticipantId[] {
  return Object.keys(names) as ParticipantId[]
}

/** The reserved participant id the facilitator announces itself, and records its
 *  own estimates, under. A participant's id is a random UUID (see
 *  `getOrCreateParticipantId`), so it can never collide with this value. */
export const FACILITATOR_PARTICIPANT_ID = 'facilitator' as ParticipantId
