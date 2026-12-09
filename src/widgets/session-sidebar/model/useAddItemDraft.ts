import { useState } from 'react'
import { useItemActions } from '../../../application'
import { createItemTitle } from '../../../domain/itemTitle'

/** The sidebar's "add an item" input: the typed draft, and adding it as a new
 *  item. A blank draft adds nothing and stays in the input. */
export function useAddItemDraft() {
  const { addItem } = useItemActions()
  const [draft, setDraft] = useState('')

  function add() {
    const title = createItemTitle(draft)
    if (!title.ok) return
    addItem(title.value)
    setDraft('')
  }

  return { draft, setDraft, add }
}
