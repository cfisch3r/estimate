// The browser's RTCPeerConnectionState and RTCIceConnectionState values, listed
// here so the domain needs no DOM types.

export const PEER_CONNECTION_STATES = [
  'new',
  'connecting',
  'connected',
  'disconnected',
  'failed',
  'closed',
] as const

export const ICE_CONNECTION_STATES = [
  'new',
  'checking',
  'connected',
  'completed',
  'disconnected',
  'failed',
  'closed',
] as const

/** A browser that adds a state records it as `unknown`, not as text the
 *  report can't name. */
export type PeerConnectionState = (typeof PEER_CONNECTION_STATES)[number] | 'unknown'

export type IceConnectionState = (typeof ICE_CONNECTION_STATES)[number] | 'unknown'

export function peerConnectionStateOf(state: string): PeerConnectionState {
  return PEER_CONNECTION_STATES.find((known) => known === state) ?? 'unknown'
}

export function iceConnectionStateOf(state: string): IceConnectionState {
  return ICE_CONNECTION_STATES.find((known) => known === state) ?? 'unknown'
}
