import { sessionNameIn } from '../../domain/sessionLifecycle'
import type { ParticipantId } from '../../domain/participantId'
import type { SessionCode } from '../../domain/sessionCode'
import { deriveConnectionStatus, shouldBroadcastSnapshot } from '../../domain/connection'
import { shouldPruneDeparted } from '../../domain/roster'
import { roundFor } from '../../domain/round'
import { buildSessionSnapshot, snapshotChangeKey } from '../../domain/snapshot'
import type { FacilitatorSession } from '../ports/outbound/networkTransport'
import { useConnectionStore } from '../stores/connection'
import { useFacilitatorRoundStore } from '../stores/facilitatorRound'
import { useSessionStore } from '../stores/session'
import type { LiveLink, RoleOpening } from './liveLink'

export interface FacilitatorRole {
  /** Open `code` as the facilitator, leaving whatever was open. */
  open(code: SessionCode): void
}

/** The facilitator owns the session's state: it takes the estimates, answers a
 *  newcomer's snapshot request and broadcasts every real change. What a
 *  snapshot contains and when a departed participant is forgotten are pure
 *  policies in `src/domain`. */
export function createFacilitatorRole(deps: { link: LiveLink }): FacilitatorRole {
  const opening: RoleOpening<FacilitatorSession> = {
    role: 'facilitator',
    join: (joinSession, code) => joinSession.asFacilitator(code),
    statusOf: (state) => deriveConnectionStatus('facilitator', state.status, false),
    attach: (session) => {
      // Trystero's onPeerLeave gives a peerId (a connection), not a
      // participantId (a person): this map, built from inbound announces, is
      // what lets a departure be resolved back to the participant who left,
      // and lets the roster report who's currently connected.
      const peerParticipants = new Map<string, ParticipantId>()

      // Computed fresh on demand: both as the payload of a change broadcast and
      // as the answer to a participant's `requestSnapshot` pull.
      const computeSnapshot = () => {
        const { lifecycle, unit, items, activeItemId } = useSessionStore.getState()
        return buildSessionSnapshot({
          sessionName: sessionNameIn(lifecycle),
          unit,
          items,
          activeItemId,
          rounds: useFacilitatorRoundStore.getState().rounds,
          participantNames: useConnectionStore.getState().participantNames,
          connectedParticipantIds: new Set(peerParticipants.values()),
        })
      }

      // Broadcast on real changes, not on every unrelated store update (notes
      // typing, name edits, …).
      let lastSnapshotKey = ''
      const broadcast = () => {
        const connection = useConnectionStore.getState()
        if (!shouldBroadcastSnapshot(connection.mode, connection.role)) return
        const snapshot = computeSnapshot()
        const key = snapshotChangeKey(snapshot)
        if (key === lastSnapshotKey) return
        lastSnapshotKey = key
        session.sendSnapshot(snapshot)
      }

      const unsubscribers = [
        session.onEstimate((itemId, estimate, _peerId, round) => {
          const { items, activeItemId } = useSessionStore.getState()
          const active = items.find((item) => item.id === activeItemId)
          useFacilitatorRoundStore
            .getState()
            .applyRemoteEstimate(active, itemId, estimate, round)
        }),
        session.onSnapshotRequest(() => computeSnapshot()),
        session.onAnnounce((announce, peerId) =>
          peerParticipants.set(peerId, announce.participantId),
        ),
        session.onPeerLeave((peerId) => {
          const participantId = peerParticipants.get(peerId)
          if (participantId === undefined) return
          peerParticipants.delete(peerId)
          const { activeItemId } = useSessionStore.getState()
          const { rounds } = useFacilitatorRoundStore.getState()
          const submissions = activeItemId
            ? roundFor(rounds, activeItemId).submissions
            : []
          if (
            shouldPruneDeparted(
              participantId,
              peerParticipants.values(),
              submissions.map((s) => s.participantId),
            )
          ) {
            useConnectionStore.getState().removeParticipant(participantId)
          }
        }),
        useSessionStore.subscribe(broadcast),
        useFacilitatorRoundStore.subscribe(broadcast),
        useConnectionStore.subscribe(broadcast),
      ]
      broadcast()
      return unsubscribers
    },
  }

  return { open: (code) => deps.link.open(code, opening) }
}
