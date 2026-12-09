import { savedSessionOf } from '../../domain/savedSession'
import { today } from './today'
import { useSessionFiles } from '../ports/sessionFilesContext'
import { useSessionStore } from '../stores'

/** Save the session: hand what a save keeps to the user as a file dated with
 *  today's local date, and remember it as the saved state. A running live
 *  round is not part of a saved session, so saving is safe in any mode.
 *  Returns the file's name, for the UI to confirm the save. */
export function useSaveSession(): () => string {
  const sessionFiles = useSessionFiles()

  return () => {
    const { lifecycle, unit, items, markSaved } = useSessionStore.getState()
    if (lifecycle.status !== 'started') throw new Error('Only a started session is saved')
    const saved = savedSessionOf({ sessionName: lifecycle.sessionName, unit, items })
    const fileName = sessionFiles.save(saved, today())
    markSaved(saved)
    return fileName
  }
}
