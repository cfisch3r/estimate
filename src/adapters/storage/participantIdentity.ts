import { createParticipantId, type ParticipantId } from '../../domain/participantId'

const STORAGE_KEY = 'estimate.participantId'

/** A participant's id must survive a drop/rejoin in the same browser tab or window,
 *  so `item.submissions` (keyed by `participantId`) can tell a reconnect apart from a
 *  new person. Persisting it in `localStorage` means two tabs in the same browser
 *  share an identity — an accepted trade-off (see ADR-003), surfaced to the user as a
 *  warning in the join UI rather than solved here. */
export function getOrCreateParticipantId(): ParticipantId {
  try {
    const existing = createParticipantId(localStorage.getItem(STORAGE_KEY) ?? '')
    if (existing.ok) return existing.value

    const id = freshParticipantId()
    localStorage.setItem(STORAGE_KEY, id)
    return id
  } catch {
    // Storage blocked or unavailable (e.g. private browsing, locked-down browser
    // settings) — fall back to a fresh id for this join rather than
    // failing the join outright.
    return freshParticipantId()
  }
}

function freshParticipantId(): ParticipantId {
  const id = createParticipantId(crypto.randomUUID())
  if (!id.ok) throw new Error('crypto.randomUUID() returned a blank id')
  return id.value
}
