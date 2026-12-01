import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'
import { createJoinSession } from '../adapters/network/session'
import {
  createFacilitatorRole,
  createLiveLink,
  createParticipantRole,
  LiveSessionContext,
  type DiagnosticsLog,
  type LiveLink,
  type LiveSessionApi,
} from '../application/composition'

/** Composition point for the live session: wires the Trystero adapter, recording
 *  into `diagnostics`, into the application's live link, creates each role's
 *  side on top of it, provides them to the tree, and leaves the room when the
 *  app unmounts. */
export function LiveSessionProvider({
  diagnostics,
  children,
}: {
  diagnostics: DiagnosticsLog
  children: ReactNode
}) {
  const wiringRef = useRef<{ link: LiveLink; api: LiveSessionApi } | null>(null)
  if (wiringRef.current === null) {
    const link = createLiveLink({
      joinSession: createJoinSession({ diagnostics }),
      diagnostics,
    })
    wiringRef.current = {
      link,
      api: {
        link,
        facilitator: createFacilitatorRole({ link }),
        participant: createParticipantRole({ link }),
      },
    }
  }
  const { link, api } = wiringRef.current

  useEffect(() => link.dispose, [link])

  return <LiveSessionContext.Provider value={api}>{children}</LiveSessionContext.Provider>
}
