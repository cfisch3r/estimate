import { createAttemptNumber, type AttemptNumber } from './diagnosis/attemptNumber'
import { createShortPeerId, type ShortPeerId } from './diagnosis/peerIds'
import { createTabId, type TabId } from './diagnosis/tabId'
import { savedSessionOf } from './savedSession'
import {
  loadedSession,
  type LoadedSession,
  type SessionHoldings,
  type StartedSession,
} from './sessionLifecycle'
import { createCalendarDay, type CalendarDay } from './calendarDay'
import {
  aggregateEstimates,
  computeCI90,
  createAggregateResult,
  createEstimate,
  estimateErrorText,
} from './estimate'
import type { AggregateResult, Estimate } from './estimate'
import { createDisplayName, type DisplayName } from './displayName'
import {
  createParticipantId,
  type ParticipantId,
  type ParticipantNames,
} from './participantId'
import { createItemId, type ItemId } from './itemId'
import { createSessionName, type SessionName } from './sessionName'
import { createItemTitle, type ItemTitle } from './itemTitle'
import { parseSessionCode, type SessionCode } from './sessionCode'
import { createRoundNumber, FIRST_ROUND, type RoundNumber } from './roundNumber'
import type { FacilitatorRound, Item, RoundReveal } from './types'

/** Overrides for a fixture typed by `RoundReveal`: other fields freely, and the
 *  reveal state only as a whole arm. */
export type RevealOverrides<T extends RoundReveal> = Partial<Omit<T, keyof RoundReveal>> &
  (RoundReveal | { revealed?: never; submissions?: never })

export function estimateOf(
  participantId: string,
  best = 1,
  likely = 2,
  worst = 3,
): Estimate {
  const result = createEstimate({
    participantId: participantIdOf(participantId),
    best,
    likely,
    worst,
  })
  if (!result.ok) throw new Error(estimateErrorText(result.error))
  return result.value
}

type ItemOverrides = Partial<Omit<Item, 'id' | 'title'>> & { id?: string; title?: string }

export function itemOf({
  id = 'item-1',
  title = 'Item',
  ...overrides
}: ItemOverrides = {}): Item {
  return {
    id: itemIdOf(id),
    title: itemTitleOf(title),
    description: '',
    notes: '',
    finalResult: null,
    ...overrides,
  }
}

export function finalizedItemOf(overrides: ItemOverrides = {}): Item {
  return itemOf({ finalResult: aggregateEstimates([estimateOf('p')]), ...overrides })
}

/** A final result with the given range and the 90% value the formula gives. */
export function aggregateOf(min: number, expected: number, max: number): AggregateResult {
  const result = createAggregateResult({
    min,
    expected,
    max,
    ci90: computeCI90(expected, min, max),
  })
  if (!result.ok) throw new Error(result.error)
  return result.value
}

export function displayNameOf(raw: string): DisplayName {
  const name = createDisplayName(raw)
  if (!name.ok) throw new Error(`displayNameOf: invalid name "${raw}"`)
  return name.value
}

export function sessionCodeOf(raw: string): SessionCode {
  const code = parseSessionCode(raw)
  if (!code.ok) throw new Error(`sessionCodeOf: invalid code "${raw}"`)
  return code.value
}

export function participantIdOf(raw: string): ParticipantId {
  const id = createParticipantId(raw)
  if (!id.ok) throw new Error(`participantIdOf: invalid id "${raw}"`)
  return id.value
}

/** A name map from plain ids and names, for test literals. */
export function participantNamesOf(raw: Record<string, string>): ParticipantNames {
  return Object.fromEntries(
    Object.entries(raw).map(([id, name]) => [participantIdOf(id), displayNameOf(name)]),
  )
}

export function itemTitleOf(raw: string): ItemTitle {
  const title = createItemTitle(raw)
  if (!title.ok) throw new Error(`itemTitleOf: invalid title "${raw}"`)
  return title.value
}

export function itemIdOf(raw: string): ItemId {
  const id = createItemId(raw)
  if (!id.ok) throw new Error(`itemIdOf: invalid id "${raw}"`)
  return id.value
}

export function sessionNameOf(raw: string): SessionName {
  const name = createSessionName(raw)
  if (!name.ok) throw new Error(`sessionNameOf: invalid name "${raw}"`)
  return name.value
}

/** A calendar day a test names; throws on one that doesn't exist. */
export function dayOf(year: number, month: number, day: number): CalendarDay {
  const created = createCalendarDay(year, month, day)
  if (!created.ok) throw new Error(`No such day: ${year}-${month}-${day}`)
  return created.value
}

/** A session started under `name`, compared with `holdings` (no items, days,
 *  unless given) for unsaved changes. */
export function startedAs(
  name: string,
  holdings: SessionHoldings = { unit: 'days', items: [] },
): StartedSession {
  const sessionName = sessionNameOf(name)
  return {
    status: 'started',
    sessionName,
    savedBaseline: savedSessionOf({ sessionName, ...holdings }),
  }
}

/** A session named `name`, loaded from `fileName` and waiting for a mode. */
export function loadedAs(name: string, fileName: string): LoadedSession {
  return loadedSession(
    savedSessionOf({ sessionName: sessionNameOf(name), unit: 'days', items: [] }),
    fileName,
  )
}

/** A tab id a test names; throws on a blank one. */
export function tabIdOf(raw: string): TabId {
  const id = createTabId(raw)
  if (!id.ok) throw new Error(`tabIdOf: invalid id "${raw}"`)
  return id.value
}

/** A short peer id a test names; throws on a blank one. */
export function shortPeerIdOf(raw: string): ShortPeerId {
  const id = createShortPeerId(raw)
  if (!id.ok) throw new Error(`shortPeerIdOf: invalid id "${raw}"`)
  return id.value
}

/** An attempt number a test names; throws below 1 or on a fraction. */
export function attemptOf(raw: number): AttemptNumber {
  const attempt = createAttemptNumber(raw)
  if (!attempt.ok) throw new Error(`attemptOf: invalid attempt ${raw}`)
  return attempt.value
}

/** A round number a test names; throws below 0 or on a fraction. */
export function roundNumberOf(raw: number): RoundNumber {
  const round = createRoundNumber(raw)
  if (!round.ok) throw new Error(`roundNumberOf: invalid round ${raw}`)
  return round.value
}

/** A facilitator's round a test names; the first, open and empty by default. */
export function facilitatorRoundOf(
  overrides: Partial<FacilitatorRound> = {},
): FacilitatorRound {
  return { round: FIRST_ROUND, revealed: false, submissions: [], ...overrides }
}
