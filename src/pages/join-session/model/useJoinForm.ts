import { useState } from 'react'
import { hasSessionCode } from '../../../domain/connection'
import { createDisplayName } from '../../../domain/displayName'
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
  const displayName = createDisplayName(name)
  const canSubmit = hasSessionCode(code) && displayName.ok

  function submit() {
    if (hasSessionCode(code) && displayName.ok) join(code, displayName.value)
  }

  return { code, setCode, name, setName, canSubmit, submit, connecting, failed, leave }
}
