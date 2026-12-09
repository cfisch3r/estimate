import { useSessionStore } from '../../../application'
import { createSessionName, type SessionName } from '../../../domain/sessionName'
import { useCommittedDraft } from '../../../shared/lib/useCommittedDraft'

/** The Workspace's session name field: a draft committed on Enter or on leaving
 *  the field. `refusal` words why a blank draft went back to `name`, for a
 *  screen reader that has already left the field. */
export function useSessionNameField(name: SessionName) {
  const setSessionName = useSessionStore((s) => s.setSessionName)
  const field = useCommittedDraft({
    value: name,
    parse: createSessionName,
    onCommit: setSessionName,
  })
  return {
    text: field.text,
    change: field.change,
    commit: field.commit,
    onKeyDown: field.onKeyDown,
    refusal: field.refused ? `A session needs a name, so it is still ${name}.` : '',
  }
}
