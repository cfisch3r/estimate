import { useNavigate } from 'react-router'
import { useEndSession } from '../../../application'
import { ROUTES } from '../../../shared/lib/routes'

export function useLeaveLiveSession(): () => void {
  const endSession = useEndSession()
  const navigate = useNavigate()

  return () => {
    endSession()
    navigate(ROUTES.modeSelect)
  }
}
