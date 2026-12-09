import { createItemId, type ItemId } from '../../domain/itemId'
import type { ItemTitle } from '../../domain/itemTitle'
import { create } from 'zustand'
import { DEFAULT_ESTIMATION_UNIT } from '../../domain/estimate'
import type { EstimationUnit } from '../../domain/estimate'
import {
  appendItem,
  firstPendingItemId,
  moveItem,
  removeItemFrom,
  renameItem,
  updateItem,
} from '../../domain/item'
import { newSession, restoredItems, savedSessionOf } from '../../domain/savedSession'
import type { SessionContent } from '../../domain/savedSession'
import type { CalendarDay } from '../../domain/calendarDay'
import type { SessionName } from '../../domain/sessionName'
import type { SavedSession } from '../../domain/savedSession'
import type { Item } from '../../domain/types'

export interface SessionStore {
  /** Null until a mode starts the session, or, for a participant, until the
   *  facilitator's first snapshot arrives. */
  sessionName: SessionName | null
  unit: EstimationUnit
  items: Item[]
  activeItemId: ItemId | null
  /** What the last save or load held, or the session as it started: what
   *  "unsaved changes" compares against. Null until then. */
  savedBaseline: SavedSession | null
  /** The name of the file this session was loaded from, until the session is
   *  reset — what tells mode selection a loaded session is waiting to start.
   *  Null for a session that wasn't loaded. */
  loadedFrom: string | null
  /** Whether a mode has started on this session and it hasn't been left yet.
   *  Mode selection sends a started session back to its Workspace, so the
   *  browser's Back button never skips the leave confirmation or offers a
   *  load over a running session. */
  started: boolean

  setSessionName: (name: SessionName) => void
  setUnit: (unit: EstimationUnit) => void
  addItem: (title: ItemTitle, description?: string) => void
  setItemTitle: (id: ItemId, title: ItemTitle) => void
  removeItem: (id: ItemId) => void
  reorderItems: (fromIndex: number, toIndex: number) => void
  /** Passing null clears the selection (e.g. after finalizing the last item
   *  that still needed one), showing the "all items finalized" empty state. */
  selectItem: (id: ItemId | null) => void
  /** Start a mode on this session: mark it started and select the first item
   *  that still needs an estimate (null if none). A session that wasn't loaded
   *  is named after `startedOn`. */
  startSession: (startedOn: CalendarDay) => void
  setItemNotes: (id: ItemId, notes: string) => void
  setItemDescription: (id: ItemId, description: string) => void
  /** Back to a new session: every field as it starts, the default unit
   *  included — a participant's unit and name come from the facilitator's
   *  snapshot and must not leak into the next session. The one definition of
   *  "blank", shared by leaving and by discarding a loaded file. Composed with
   *  the other two stores' own resets by `useEndSession` (ADR-005). */
  resetSession: () => void
  /** Replace the whole session with one read from the file `fileName`.
   *  Nothing is selected yet: starting a mode selects the first item still
   *  needing an estimate. */
  loadSession: (session: SavedSession, fileName: string) => void
  markSaved: (saved: SavedSession) => void
}

const NEW_SESSION = {
  sessionName: null,
  unit: DEFAULT_ESTIMATION_UNIT,
  items: [],
  activeItemId: null,
  savedBaseline: null,
  loadedFrom: null,
  started: false,
} satisfies Partial<SessionStore>

export const useSessionStore = create<SessionStore>((set) => ({
  ...NEW_SESSION,

  setSessionName: (name) => set({ sessionName: name }),

  setUnit: (unit) => set({ unit }),

  addItem: (title, description = '') =>
    set((state) => appendItem(state, { id: freshItemId(), title, description })),

  setItemTitle: (id, title) =>
    set((state) => ({ items: renameItem(state.items, id, title) })),

  removeItem: (id) => set((state) => removeItemFrom(state, id)),

  reorderItems: (fromIndex, toIndex) =>
    set((state) => {
      const items = moveItem(state.items, fromIndex, toIndex)
      return items ? { items } : {}
    }),

  selectItem: (id) => set({ activeItemId: id }),
  startSession: (startedOn) =>
    set((state) => ({
      started: true,
      activeItemId: firstPendingItemId(state.items),
      ...(state.sessionName === null && startedAs(newSession(startedOn))),
    })),

  setItemNotes: (id, notes) =>
    set((state) => ({ items: updateItem(state.items, id, { notes }) })),

  setItemDescription: (id, description) =>
    set((state) => ({ items: updateItem(state.items, id, { description }) })),

  resetSession: () => set(NEW_SESSION),

  loadSession: (session, fileName) =>
    set({
      sessionName: session.sessionName,
      unit: session.unit,
      items: restoredItems(session),
      activeItemId: null,
      savedBaseline: session,
      loadedFrom: fileName,
    }),

  markSaved: (saved) => set({ savedBaseline: saved }),
}))

/** Merge a round outcome into item `id`. Module-level (not a store action) and
 *  consumed only by `round.ts`, so round mechanics stay out of this store's
 *  interface — see ADR-005, Option D. */
export function patchItem(
  id: ItemId,
  patch: Partial<Pick<Item, 'finalResult' | 'revealed' | 'round' | 'submissions'>>,
): void {
  useSessionStore.setState((state) => ({ items: updateItem(state.items, id, patch) }))
}

function freshItemId(): ItemId {
  const id = createItemId(crypto.randomUUID())
  if (!id.ok) throw new Error('crypto.randomUUID() returned a blank id')
  return id.value
}

/** A new session's fields, with itself as the baseline: nothing to lose yet. */
function startedAs(session: SessionContent) {
  return { sessionName: session.sessionName, savedBaseline: savedSessionOf(session) }
}
