import { useRef, useState } from 'react'

/** A text field that edits `value` through a draft: typing changes only the
 *  draft, `commit` (Enter, or leaving the field) hands a draft `parse` accepts
 *  to `onCommit`, and a refused draft, or `cancel` (Escape), goes back to
 *  `value`. While nothing is being edited the field shows `value`, so a change
 *  from elsewhere shows at once. `refused` says the last commit was refused,
 *  until the next edit. */
export function useCommittedDraft<T extends string>({
  value,
  parse,
  onCommit,
}: {
  value: T
  parse: (draft: string) => { ok: true; value: T } | { ok: false }
  onCommit: (next: T) => void
}) {
  const [draft, setDraftState] = useState<string | null>(null)
  const [refused, setRefused] = useState(false)
  // A field that unmounts on Escape can still fire its blur from the render
  // before: the ref lets that stale `commit` see the draft is gone.
  const draftRef = useRef<string | null>(null)

  function setDraft(next: string | null) {
    draftRef.current = next
    setDraftState(next)
  }

  function edit(text: string) {
    setRefused(false)
    setDraft(text)
  }

  function commit() {
    const current = draftRef.current
    if (current === null) return
    setDraft(null)
    const next = parse(current)
    setRefused(!next.ok)
    if (next.ok && next.value !== value) onCommit(next.value)
  }

  function cancel() {
    setDraft(null)
  }

  return {
    text: draft ?? value,
    editing: draft !== null,
    refused,
    start: () => edit(value),
    change: edit,
    commit,
    cancel,
    onKeyDown: (event: { key: string }) => {
      if (event.key === 'Enter') commit()
      if (event.key === 'Escape') cancel()
    },
  }
}
