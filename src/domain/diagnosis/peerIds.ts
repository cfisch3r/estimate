/** Enough of a Trystero peer id to tell the lines of one session apart; the
 *  ids are random per page load anyway. */
const SHORT_PEER_ID_LENGTH = 6

declare const ShortPeerIdBrand: unique symbol

/** The first characters of a peer id, as the diagnosis records it. Only
 *  producible via shortPeerId(); the brand is compile-time only. */
export type ShortPeerId = string & { readonly [ShortPeerIdBrand]: true }

export function shortPeerId(peerId: string): ShortPeerId {
  return peerId.slice(0, SHORT_PEER_ID_LENGTH) as ShortPeerId
}

/** `text` with every full peer id in `peerIds` shortened, for error texts that
 *  embed one (Trystero's join failures do). */
export function shortenPeerIdsIn(text: string, peerIds: string[]): string {
  return peerIds
    .filter((peerId) => peerId !== '')
    .reduce(
      (shortened, peerId) => shortened.replaceAll(peerId, shortPeerId(peerId)),
      text,
    )
}
