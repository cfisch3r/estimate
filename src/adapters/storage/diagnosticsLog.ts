import type {
  DiagnosticsLog,
  DiagnosticsReading,
} from '../../application/ports/outbound/diagnosticsLog'
import {
  DIAGNOSTICS_CAP,
  keepNewest,
  mergeByTime,
  staleTabs,
} from '../../domain/diagnosis/log'
import { createTabId, type TabId } from '../../domain/diagnosis/tabId'
import type { DiagnosticEntry } from '../../domain/diagnosis/types'
import { isoTimestampOf } from '../../domain/timestamps'
import { parseStoredEntry } from './storedDiagnosticEntry'

/** Each tab writes only under its own key, so two tabs never overwrite each
 *  other's entries; reading merges every key. */
const KEY_PREFIX = 'estimate.diagnostics.'
/** Outside the prefix, so a read never mistakes it for a tab. */
const PROBE_KEY = 'estimate.diagnosticsProbe'

export interface DiagnosticsLogOptions {
  /** Where entries live; `localStorage` by default. A getter, because merely
   *  touching `localStorage` throws in some locked-down browsers. */
  storage?: () => Storage
  /** This tab's label in the report; random by default. */
  tabId?: TabId
  /** The time of an entry; the current time by default. */
  now?: () => Date
  userAgent?: string
}

/** Four random lowercase letters and digits: short enough to label every report
 *  line, and safe inside a storage key. */
function freshTabId(): TabId {
  const id = createTabId(Math.random().toString(36).slice(2, 6).padEnd(4, '0'))
  if (!id.ok) throw new Error('a padded random tab id came out blank')
  return id.value
}

const keyOf = (tab: TabId) => `${KEY_PREFIX}${tab}`

const tabOf = (key: string) => createTabId(key.slice(KEY_PREFIX.length))

/** The diagnostics log in browser storage. Recording must never get
 *  in the way of the live session: every storage access is caught, and after
 *  the first failure the log stops recording and reports itself unavailable.
 *  A tab keeps at most `DIAGNOSTICS_CAP` entries under its own key and a read
 *  keeps the newest `DIAGNOSTICS_CAP` across tabs; a new tab removes the keys of
 *  tabs none of whose entries a read would keep, so old tabs don't fill the
 *  storage. */
export function createDiagnosticsLog(
  options: DiagnosticsLogOptions = {},
): DiagnosticsLog {
  const storage = options.storage ?? (() => localStorage)
  const tabId = options.tabId ?? freshTabId()
  const now = options.now ?? (() => new Date())
  const userAgent = options.userAgent ?? globalThis.navigator?.userAgent ?? ''

  let available = probe()
  if (available) removeStaleTabs()

  function probe(): boolean {
    try {
      storage().setItem(PROBE_KEY, '1')
      storage().removeItem(PROBE_KEY)
      return true
    } catch {
      return false
    }
  }

  function diagnosticsKeys(store: Storage): string[] {
    return Array.from({ length: store.length }, (_, index) => store.key(index)).filter(
      (key): key is string => key?.startsWith(KEY_PREFIX) ?? false,
    )
  }

  /** The entries `tab` stored, leaving out any that can't be read: a corrupt
   *  value or entry is left out of the report, not allowed to break it. */
  function readTab(store: Storage, tab: TabId): DiagnosticEntry[] {
    let value: unknown
    try {
      value = JSON.parse(store.getItem(keyOf(tab)) ?? '[]')
    } catch {
      return []
    }
    if (!Array.isArray(value)) return []
    return value
      .map((raw) => parseStoredEntry(raw, tab))
      .filter((entry) => entry !== null)
  }

  /** Every tab's entries, skipping a key that names no tab. */
  function readAll(store: Storage): Map<TabId, DiagnosticEntry[]> {
    const perTab = new Map<TabId, DiagnosticEntry[]>()
    for (const key of diagnosticsKeys(store)) {
      const tab = tabOf(key)
      if (tab.ok) perTab.set(tab.value, readTab(store, tab.value))
    }
    return perTab
  }

  function removeStaleTabs(): void {
    try {
      const store = storage()
      for (const key of diagnosticsKeys(store)) {
        if (!tabOf(key).ok) store.removeItem(key)
      }
      for (const tab of staleTabs(readAll(store), DIAGNOSTICS_CAP)) {
        store.removeItem(keyOf(tab))
      }
    } catch {
      available = false
    }
  }

  const ownKey = keyOf(tabId)

  return {
    record(event) {
      if (!available) return
      try {
        const store = storage()
        const entry: DiagnosticEntry = {
          ...event,
          at: isoTimestampOf(now()),
          tab: tabId,
        }
        const own = readTab(store, tabId)
        store.setItem(
          ownKey,
          JSON.stringify(keepNewest([...own, entry], DIAGNOSTICS_CAP)),
        )
      } catch {
        available = false
      }
    },

    read(): DiagnosticsReading {
      if (available) {
        try {
          return {
            available: true,
            entries: keepNewest(mergeByTime(readAll(storage())), DIAGNOSTICS_CAP),
            userAgent,
          }
        } catch {
          available = false
        }
      }
      return { available: false, entries: [], userAgent }
    },

    clear() {
      try {
        const store = storage()
        for (const key of diagnosticsKeys(store)) store.removeItem(key)
      } catch {
        // Nothing to clear when storage can't be reached.
      }
    },
  }
}
