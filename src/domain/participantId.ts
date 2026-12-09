import type { Result } from './estimate'

declare const ParticipantIdBrand: unique symbol

/** Who an estimate, an announce or a roster row belongs to. The brand is
 *  compile-time only, so it stays a plain string on the wire. */
export type ParticipantId = string & { readonly [ParticipantIdBrand]: true }

/** Refuses an id that is blank. Never trims: an id is a key that must match
 *  across estimates, announces and roster rows exactly as it was sent. */
export function createParticipantId(raw: string): Result<ParticipantId, 'blank'> {
  if (raw.trim().length === 0) return { ok: false, error: 'blank' }
  return { ok: true, value: raw as ParticipantId }
}

/** The ids a name map is keyed by. Its keys are participant ids by
 *  construction; `Object.keys` can only type them as strings. */
export function participantIdsOf(
  record: Readonly<Record<string, unknown>>,
): ParticipantId[] {
  return Object.keys(record) as ParticipantId[]
}

/** The reserved participant id the facilitator announces itself, and records its
 *  own estimates, under. A participant's id is a random UUID (see
 *  `getOrCreateParticipantId`), so it can never collide with this value. */
export const FACILITATOR_PARTICIPANT_ID = 'facilitator' as ParticipantId

/** The stand-in id a participant's own estimate is recorded under before a join
 *  has stored a real one. */
export const LOCAL_PARTICIPANT_ID = 'me' as ParticipantId
