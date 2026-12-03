/** Why leaving the workspace needs a second click, if it does: `'unsaved'`
 *  when the session holds changes no saved file has (they would be lost),
 *  `'live-peers'` when a live session still has peers (leaving ends it for
 *  them too), `'unsaved-and-live-peers'` when both hold — each loss is named,
 *  neither hides the other — else `'none'`. */
export type LeaveConfirmation =
  'none' | 'unsaved' | 'live-peers' | 'unsaved-and-live-peers'

/** Only a live session has peers, so a peer count above 0 means live
 *  teammates would lose the session. */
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
