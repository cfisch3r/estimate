import type { Result } from '../result'

/** Enough of a Trystero peer id to tell the lines of one session apart; the
 *  ids are random per page load anyway. */
const SHORT_PEER_ID_LENGTH = 6

declare const ShortPeerIdBrand: unique symbol

/** The first characters of a peer id, as the diagnosis records it. Only
 *  producible via createShortPeerId(); the brand is compile-time only. */
export type ShortPeerId = string & { readonly [ShortPeerIdBrand]: true }

/** A blank id would name no peer; a longer one is cut, and still names the
 *  same peer as the other lines. */
export function createShortPeerId(peerId: string): Result<ShortPeerId, 'blank'> {
  if (peerId.trim().length === 0) return { ok: false, error: 'blank' }
  return { ok: true, value: peerId.slice(0, SHORT_PEER_ID_LENGTH) as ShortPeerId }
}

/** `text` with every full peer id in `peerIds` shortened, for error texts that
 *  embed one (Trystero's join failures do). */
export function shortenPeerIdsIn(text: string, peerIds: string[]): string {
  return peerIds.reduce((shortened, peerId) => {
    const short = createShortPeerId(peerId)
    return short.ok ? shortened.replaceAll(peerId, short.value) : shortened
  }, text)
}
