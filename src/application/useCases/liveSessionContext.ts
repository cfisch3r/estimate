import { createContext } from 'react'
import type { FacilitatorRole } from './facilitatorRole'
import type { LiveLink } from './liveLink'
import type { ParticipantRole } from './participantRole'

/** What the use cases reach through `useLiveSession`: the shared live link, for
 *  reconnecting and leaving, and each role's side, for opening as that role. */
export interface LiveSessionApi {
  link: Pick<LiveLink, 'reopen' | 'leave'>
  facilitator: FacilitatorRole
  participant: ParticipantRole
}

export const LiveSessionContext = createContext<LiveSessionApi | null>(null)
