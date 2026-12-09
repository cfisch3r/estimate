import { useState } from 'react'

/** A text field that edits `value` through a draft: typing changes only the
 *  draft, `commit` hands a draft `parse` accepts to `onCommit`, and a refused
 *  draft, or `cancel`, goes back to `value`. While nothing is being edited the
 *  field shows `value`, so a change from elsewhere shows at once. */
export function useCommittedDraft<T extends string>({
  value,
  parse,
  onCommit,
}: {
  value: T
  parse: (draft: string) => { ok: true; value: T } | { ok: false }
  onCommit: (next: T) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)

  function commit() {
    if (draft === null) return
    setDraft(null)
    const next = parse(draft)
    if (next.ok && next.value !== value) onCommit(next.value)
  }

  return {
    text: draft ?? value,
    editing: draft !== null,
    start: () => setDraft(value),
    change: (text: string) => setDraft(text),
    commit,
    cancel: () => setDraft(null),
  }
}
