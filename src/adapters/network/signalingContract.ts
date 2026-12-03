import type { RoomErrorCode } from 'trystero'
import type { ActionRoom } from './actions'

type Unsubscribe = () => void

/** The contract both signaling strategies (`signaling.ts`'s production Nostr
 *  one and `signaling.wsRelay.ts`'s test-only one) implement — `session.ts`
 *  picks between them (see its own `import.meta.env.MODE` check) but only
 *  ever programs against this shape.
 *
 *  Versioned with Trystero's wire protocol: Trystero's signaling topics carry
 *  no version of their own, so a new id is what keeps a browser on an older
 *  build, whose protocol a newer one can't speak, from meeting the newer peers
 *  and failing every handshake with them. */
export const APP_ID = 'estimate-app-v2'

/** The subset of Trystero's `Room` `session.ts` needs — `ActionRoom` (the
 *  actions/messaging surface) plus the peer lifecycle and error listeners and
 *  `leave()` that `joinSession` wires up itself. */
export type SignalingRoom = ActionRoom & {
  onPeerJoin(handler: (peer: { peerId: string }) => void): Unsubscribe
  onPeerLeave(handler: (peer: { peerId: string }) => void): Unsubscribe
  onError(handler: (failure: RoomFailure) => void): Unsubscribe
  leave(): Promise<void>
}

/** What Trystero reports when something in the room fails (its `RoomError`):
 *  a code for what failed, the error text, and the peer it failed with, if
 *  any. */
export interface RoomFailure {
  code: RoomErrorCode
  message: string
  peerId?: string
}

export interface JoinSignalingRoomOptions {
  password?: string
  /** The `RTCPeerConnection` class Trystero builds its connections from. */
  rtcPolyfill?: typeof RTCPeerConnection
}
