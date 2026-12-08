import { useLayoutEffect } from 'react'
import { useNavigate } from 'react-router'
import { currentScreenAccess } from '../../../application'
import { ROUTES } from '../../../shared/lib/routes'

/** Sends a visitor who shouldn't be on the participant estimate screen
 *  elsewhere (screen-flow.md, "Screen flow"). The stores aren't persisted, so a reload lands
 *  here with no session.
 *
 *  Checked only at mount: leaving mid-session already navigates away itself
 *  (`useLeaveLiveSession`), so a reactive check would navigate a second time. A
 *  layout effect, so the redirect lands before the browser paints; otherwise
 *  someone else's session, or none, flashes on screen first. */
export function useParticipantSessionGuard() {
  const navigate = useNavigate()

  useLayoutEffect(() => {
    const access = currentScreenAccess('estimate')
    if (access !== 'allow') {
      navigate(ROUTES[access], { replace: true })
    }
  }, [navigate])
}
