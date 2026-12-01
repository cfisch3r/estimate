import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { createJoinSession } from '../adapters/network/session'
import {
  createLiveSessionApi,
  LiveSessionContext,
  type DiagnosticsLog,
} from '../application/composition'

/** Composition point for the live session: wires the Trystero adapter, recording
 *  into `diagnostics`, into the application's live session, provides its
 *  `LiveSessionApi` to the tree, and leaves the room when the app unmounts. */
export function LiveSessionProvider({
  diagnostics,
  children,
}: {
  diagnostics: DiagnosticsLog
  children: ReactNode
}) {
  const liveSessionRef = useRef<ReturnType<typeof createLiveSessionApi> | null>(null)
  if (liveSessionRef.current === null) {
    liveSessionRef.current = createLiveSessionApi({
      joinSession: createJoinSession({ diagnostics }),
      diagnostics,
    })
  }
  const { api, dispose } = liveSessionRef.current

  useEffect(() => dispose, [dispose])

  return <LiveSessionContext.Provider value={api}>{children}</LiveSessionContext.Provider>
}
