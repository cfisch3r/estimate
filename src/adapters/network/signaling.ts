import { joinRoom } from 'trystero'
import {
  APP_ID,
  type SignalingRoom,
  type JoinSignalingRoomOptions,
} from './signalingContract'

/** Production signaling strategy: Nostr relays, per ADR-001/docs/technical/architecture.md.
 *  `session.ts` picks between this and `signaling.wsRelay.ts` (test-only) by
 *  `import.meta.env.MODE` — see ADR-007. Trystero keeps no identity of its own
 *  (`identity: 'none'`): the participant id is ours (ADR-003). */
export function joinSignalingRoom(
  sessionId: string,
  options: JoinSignalingRoomOptions = {},
): SignalingRoom {
  return joinRoom(
    {
      appId: APP_ID,
      identity: 'none',
      password: options.password,
      rtcPolyfill: options.rtcPolyfill,
    },
    sessionId,
  )
}
