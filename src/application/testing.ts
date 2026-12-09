// Test seeding only: the full stores, so a test can `setState` any field. The lint
// rule limits importing this to test files; production code uses the barrel (UI) or
// `./stores` (use cases, the live link and the role components).
export {
  useSessionStore,
  useConnectionStore,
  useFacilitatorRoundStore,
  useParticipantRoundStore,
} from './stores'

import { useConnectionStore } from './stores'

/** Back to a disconnected, session-less connection store. */
export function resetConnectionStore(): void {
  useConnectionStore.getState().leaveLiveSession()
}
