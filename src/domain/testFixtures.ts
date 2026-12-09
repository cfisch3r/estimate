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
import { createItemTitle, type ItemTitle } from './itemTitle'
import { parseSessionCode, type SessionCode } from './sessionCode'
import type { Item, RoundReveal } from './types'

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

/** Item overrides, with the title as plain text. */
type ItemOverrides = Partial<Omit<Item, 'title'>> & { title?: string }

export function itemOf({ title = 'Item', ...overrides }: ItemOverrides = {}): Item {
  return {
    id: 'item-1',
    title: itemTitleOf(title),
    description: '',
    notes: '',
    finalResult: null,
    submissions: [],
    revealed: false,
    round: 0,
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
