import type { ItemId } from '../../domain/itemId'
import type { SessionCode } from '../../domain/sessionCode'
import { deriveConnectionStatus, ownParticipantId } from '../../domain/connection'
import type { Estimate } from '../../domain/estimate'
import { needsResend, roundKey } from '../../domain/resend'
import type { RoundNumber } from '../../domain/roundNumber'
import type { ParticipantSession } from '../ports/outbound/networkTransport'
import { useConnectionStore } from '../stores/connection'
import { useParticipantRoundStore } from '../stores/participantRound'
import { applyFacilitatorSnapshot } from './applyFacilitatorSnapshot'
import type { LiveLink, OpenLink, RoleOpening } from './liveLink'
import { withKindDrivenRetry } from './retryPolicy'

export interface ParticipantRole {
  /** Open `code` as a participant, leaving whatever was open. */
  open(code: SessionCode): void
  /** Send this participant's validated estimate (with the item and round it's
   *  for) to the facilitator only — never broadcast to the mesh (ADR-003,
   *  "Single owner"). Applies the shared kind-driven retry policy internally;
   *  the returned promise rejects only once retries are exhausted (or the
   *  failure kind isn't retryable), so callers use it purely to drive
   *  delivery-status UI, not to decide whether to retry themselves. Rejects as
   *  disconnected while no participant session is open. */
  sendEstimate(itemId: ItemId, estimate: Estimate, round: RoundNumber): Promise<void>
}

/** Rejection for a send with no open session: a link that's gone, so the
 *  submission shows as not delivered and the retry policy doesn't retry. */
function noSession(): Error {
  return Object.assign(new Error('No active session'), { kind: 'disconnected' })
}

/** A participant takes the facilitator's snapshots, pulls one whenever its
 *  session finds the facilitator (again, under a new peer), and sends and
 *  resends its own estimate. When a submission needs re-sending is a pure
 *  policy in `src/domain`. */
export function createParticipantRole(deps: { link: LiveLink }): ParticipantRole {
  let opened: { session: ParticipantSession; link: OpenLink } | null = null
  const currentSession = () => (opened?.link.isCurrent() ? opened.session : null)

  const sendEstimate: ParticipantRole['sendEstimate'] = (itemId, estimate, round) => {
    const session = currentSession()
    if (!session) return Promise.reject(noSession())
    // The session sends to the facilitator's current peer on every attempt, so
    // a retry follows a facilitator that reconnected under a new peer, and
    // rejects as disconnected while none is known. The roster check on the
    // next snapshot, not a retry here, recovers that case.
    return withKindDrivenRetry(() => {
      if (currentSession() !== session) return Promise.reject(noSession())
      return session.sendEstimate(itemId, estimate, round)
    })
  }

  const opening: RoleOpening<ParticipantSession> = {
    role: 'participant',
    join: (joinSession, code) => joinSession.asParticipant(code),
    // A participant is only "in" once its session knows the facilitator.
    statusOf: (state, session) =>
      deriveConnectionStatus('participant', state.status, session.hasFacilitator()),
    attach: (session, link) => {
      opened = { session, link }

      // `item:round` of a roster-triggered resend already in flight. Snapshots
      // can arrive faster than a resend's own retry/backoff resolves, so
      // without this a burst of snapshots before the roster catches up fires
      // one duplicate request per snapshot instead of letting the first finish.
      let resendInFlightKey: string | null = null

      return [
        session.onFacilitatorChange((present) => {
          // Needed even though the link's own state change also re-derives the
          // status: when the facilitator's peer leaves, the tracker reports the
          // state change before the session forgets the facilitator, so that
          // first derivation still sees one. Only this call corrects it to
          // connecting.
          link.syncStatus()
          if (!present) return
          withKindDrivenRetry(() => {
            if (currentSession() !== session) return Promise.reject(noSession())
            return session.requestSnapshot()
          })
            .then((snapshot) => {
              if (currentSession() === session) applyFacilitatorSnapshot(snapshot)
            })
            .catch((error) => {
              console.warn('requestSnapshot pull failed after retries:', error)
            })
        }),
        session.onFacilitatorSnapshot((snapshot) => {
          applyFacilitatorSnapshot(snapshot)
          // Correctness rests on this, not on sendEstimate's ack (ADR-003,
          // "Acknowledged submissions"): on every snapshot, check whether this
          // participant's own submission actually landed, and re-send if not.
          // This is what recovers a submission that arrived but whose ack was
          // lost on the way back, as well as one that never arrived at all.
          const participantId = ownParticipantId(useConnectionStore.getState())
          const { liveRound } = useParticipantRoundStore.getState()
          if (!liveRound || !needsResend(liveRound, participantId)) return
          // Don't stack a second resend on top of one already in flight for
          // the same item/round.
          const resendKey = roundKey(liveRound)
          if (resendInFlightKey === resendKey) return
          resendInFlightKey = resendKey
          sendEstimate(liveRound.item.id, liveRound.mySubmission, liveRound.round)
            .catch((error) => {
              console.warn('Roster-triggered resend failed:', error)
            })
            .finally(() => {
              if (resendInFlightKey === resendKey) resendInFlightKey = null
            })
        }),
      ]
    },
  }

  return { open: (code) => deps.link.open(code, opening), sendEstimate }
}
