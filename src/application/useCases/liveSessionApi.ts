import type { DiagnosticsLog } from '../ports/outbound/diagnosticsLog'
import type { JoinSession } from '../ports/outbound/networkTransport'
import { createFacilitatorRole } from './facilitatorRole'
import { createLiveLink } from './liveLink'
import type { LiveSessionApi } from './liveSessionContext'
import { createParticipantRole } from './participantRole'

/** Builds the live link on the transport and both role components on top of
 *  it: what the use cases reach through `useLiveSession`, plus `dispose` to
 *  leave the room without touching the stores. */
export function createLiveSessionApi(deps: {
  joinSession: JoinSession
  diagnostics: DiagnosticsLog
}): { api: LiveSessionApi; dispose: () => void } {
  const link = createLiveLink(deps)
  return {
    api: {
      link,
      facilitator: createFacilitatorRole({ link }),
      participant: createParticipantRole({ link }),
    },
    dispose: link.dispose,
  }
}
