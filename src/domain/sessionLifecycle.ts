import type { SessionRole } from './types'

/** Whether this role holds the session's item list, and so has a session it
 *  can save and could lose: the facilitator in a live session, and the single
 *  user. A participant only mirrors the facilitator's broadcast round, so it
 *  never has anything to save. */
export function holdsItemList(role: SessionRole): boolean {
  return role === 'facilitator'
}

/** Why leaving the workspace needs a second click, if it does: `'unsaved'`
 *  when the session holds changes no saved file has (they would be lost),
 *  `'live-peers'` when a live session still has peers (leaving ends it for
 *  them too), `'unsaved-and-live-peers'` when both hold — each loss is named,
 *  neither hides the other — else `'none'`. */
export type LeaveConfirmation =
  'none' | 'unsaved' | 'live-peers' | 'unsaved-and-live-peers'

/** Only a live session has peers: a Manual session never opens a link, and
 *  leaving a live one resets the peer count with the rest of the connection
 *  after its handlers are gone, so no peer event can raise it again. */
export function leaveConfirmation(
  peerCount: number,
  unsaved: boolean,
): LeaveConfirmation {
  const livePeers = peerCount > 0
  if (unsaved && livePeers) return 'unsaved-and-live-peers'
  if (unsaved) return 'unsaved'
  if (livePeers) return 'live-peers'
  return 'none'
}
