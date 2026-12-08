import { useState } from 'react'
import { createDisplayName } from '../../../domain/displayName'
import { parseSessionCode } from '../../../domain/sessionCode'
import {
  useJoinFlow,
  useLeaveLiveSession,
  useRunningSessionGuard,
} from '../../../features/session-lifecycle'

/** The Join screen's form: the typed code and name, whether they make a join,
 *  and the join attempt they start. */
export function useJoinForm() {
  useRunningSessionGuard('join')
  const { join, connecting, failed } = useJoinFlow()
  const leave = useLeaveLiveSession()

  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const sessionCode = parseSessionCode(code)
  const displayName = createDisplayName(name)
  const canSubmit = sessionCode.ok && displayName.ok

  function submit() {
    if (sessionCode.ok && displayName.ok) join(sessionCode.value, displayName.value)
  }

  return { code, setCode, name, setName, canSubmit, submit, connecting, failed, leave }
}
