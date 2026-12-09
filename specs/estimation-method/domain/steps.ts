import { expect } from 'vitest'
import { Given, Then, When } from 'quickpickle'
import type { DataTable, QuickPickleWorld } from 'quickpickle'
import {
  aggregateEstimates,
  checkFalsePrecision,
  checkOutlier,
  checkSymmetricRange,
  createAggregateResult,
  createEstimate,
  estimateErrorText,
  findOrderViolation,
  isEstimationUnit,
  UNCERTAINTY_GUIDANCE,
  UNCERTAINTY_LEVELS,
  uncertaintyGuidance,
  validateEstimateValues,
} from '../../../src/domain/estimate'
import type {
  AggregateResult,
  Estimate,
  EstimationUnit,
  OrderViolation,
  Result,
  UncertaintyLevel,
} from '../../../src/domain/estimate'
import { participantIdOf } from '../../../src/domain/testFixtures'

/** What one scenario builds up step by step. */
type Data = {
  /** A final result made straight from its four values. */
  made?: Result<AggregateResult>
  /** One estimate made from its three values: the factory's verdict, whose
   *  error names the rule broken. */
  estimate?: ReturnType<typeof createEstimate>
  /** The ordering check over the values given so far; null when none is broken. */
  order?: { violation: OrderViolation | null }
  estimates?: Estimate[]
  groupRange?: AggregateResult
  range?: { best: number; likely: number; worst: number }
  unit?: EstimationUnit
  value?: number
  level?: UncertaintyLevel
  best?: number
  worst?: number
}

function data(world: QuickPickleWorld): Data {
  return world.data as Data
}

function required<K extends keyof Data>(state: Data, key: K): NonNullable<Data[K]> {
  const value = state[key]
  if (value === undefined) throw new Error(`No ${key} yet — an earlier step must set it`)
  return value as NonNullable<Data[K]>
}

/** The single row of a one-row table, read as numbers by column name. */
function onlyRow(table: DataTable): (column: string) => number {
  const [row, ...rest] = table.hashes()
  if (!row || rest.length > 0) throw new Error('Give exactly one row of values')
  return (column) => {
    const text = row[column]
    if (text === undefined) throw new Error(`Missing column "${column}"`)
    return Number(text)
  }
}

/** "shows" / "does not show", "flagged" / "not flagged" and the like, as a boolean. */
function expectation(text: string, yes: string, no: string): boolean {
  if (text === yes) return true
  if (text === no) return false
  throw new Error(`Expected "${yes}" or "${no}", got "${text}"`)
}

// Final result

When('a final result is made of', (world: QuickPickleWorld, table: DataTable) => {
  const value = onlyRow(table)
  data(world).made = createAggregateResult({
    min: value('minimum'),
    expected: value('expected'),
    max: value('maximum'),
    ci90: value('90% value'),
  })
})

Then('the final result is accepted', (world: QuickPickleWorld) => {
  expect(required(data(world), 'made').ok).toBe(true)
})

Then(
  'the final result is rejected because it {}',
  (world: QuickPickleWorld, reason: string) => {
    expect(required(data(world), 'made')).toMatchObject({ ok: false, error: reason })
  },
)

// Estimate

/** The rule each reason in the spec names, as the validator's error code. */
const REJECTION_CODES: Record<string, string> = {
  "has a value that isn't a finite number": 'not-finite',
  'has a value above 1,000,000': 'too-large',
  'has a best case of 0 or less': 'non-positive',
  'has a best case above its likely case': 'best-above-likely',
  'has a likely case above its worst case': 'likely-above-worst',
}

When('an estimate is made of', (world: QuickPickleWorld, table: DataTable) => {
  const value = onlyRow(table)
  const [best, likely, worst] = [value('best'), value('likely'), value('worst')]
  data(world).estimate = createEstimate({
    participantId: participantIdOf('participant'),
    best,
    likely,
    worst,
  })
})

Then('the estimate is accepted', (world: QuickPickleWorld) => {
  expect(required(data(world), 'estimate').ok).toBe(true)
})

Then(
  'the estimate is rejected because it {}',
  (world: QuickPickleWorld, reason: string) => {
    const code = REJECTION_CODES[reason]
    if (code === undefined) throw new Error(`No rule is known for the reason "${reason}"`)
    expect(required(data(world), 'estimate')).toMatchObject({
      ok: false,
      error: { code },
    })
  },
)

/** "best", "best and worst", "best, likely and worst" as a list of fields. */
function fieldList(text: string): string[] {
  return text.split(/, | and /)
}

Then('the values breaking it are {}', (world: QuickPickleWorld, values: string) => {
  expect(required(data(world), 'estimate')).toMatchObject({
    ok: false,
    error: { fields: fieldList(values) },
  })
})

Then(
  'the estimate is described as {string}',
  (world: QuickPickleWorld, description: string) => {
    const created = required(data(world), 'estimate')
    if (created.ok) throw new Error('The estimate was accepted, so nothing describes it')
    expect(estimateErrorText(created.error)).toBe(description)
  },
)

When('only these values are given', (world: QuickPickleWorld, table: DataTable) => {
  const [row, ...rest] = table.hashes()
  if (!row || rest.length > 0) throw new Error('Give exactly one row of values')
  /** An empty cell is a value not given yet. */
  const given = (column: string) => {
    const text = row[column]
    if (text === undefined) throw new Error(`Missing column "${column}"`)
    return text.trim() === '' ? null : Number(text)
  }
  data(world).order = {
    violation: findOrderViolation(given('best'), given('likely'), given('worst')),
  }
})

Then('the order is broken by {}', (world: QuickPickleWorld, values: string) => {
  expect(required(data(world), 'order').violation?.fields).toEqual(fieldList(values))
})

Then('the order is not broken', (world: QuickPickleWorld) => {
  expect(required(data(world), 'order').violation).toBeNull()
})

// Aggregation

Given('the estimates', (world: QuickPickleWorld, table: DataTable) => {
  data(world).estimates = table.hashes().map((row) => {
    const created = createEstimate({
      participantId: participantIdOf(row['participant'] ?? ''),
      best: Number(row['best']),
      likely: Number(row['likely']),
      worst: Number(row['worst']),
    })
    if (!created.ok) throw new Error(`Not a valid estimate: ${created.error}`)
    return created.value
  })
})

When('they are aggregated', (world: QuickPickleWorld) => {
  data(world).groupRange = aggregateEstimates(required(data(world), 'estimates'))
})

Then('the group range is', (world: QuickPickleWorld, table: DataTable) => {
  const value = onlyRow(table)
  expect(required(data(world), 'groupRange')).toMatchObject({
    min: value('minimum'),
    expected: value('expected'),
    max: value('maximum'),
  })
})

Then('the group range is a valid final result', (world: QuickPickleWorld) => {
  expect(createAggregateResult(required(data(world), 'groupRange')).ok).toBe(true)
})

Then('the 90% value is {float}', (world: QuickPickleWorld, ci90: number) => {
  expect(required(data(world), 'groupRange').ci90).toBeCloseTo(ci90, 2)
})

// Symmetric range

When(
  'the range {float} \\/ {float} \\/ {float} is entered',
  (world: QuickPickleWorld, best: number, likely: number, worst: number) => {
    data(world).range = { best, likely, worst }
  },
)

/** `best` / `likely` / `worst` once they pass the estimate rules, or null: the
 *  form shows the broken rule instead of any nudge. */
function validValues(best: number, likely: number, worst: number) {
  const values = validateEstimateValues(best, likely, worst)
  return values.ok ? values.value : null
}

Then('the symmetric-range nudge {}', (world: QuickPickleWorld, nudge: string) => {
  const { best, likely, worst } = required(data(world), 'range')
  const values = validValues(best, likely, worst)
  if (values === null) throw new Error(`${best} / ${likely} / ${worst} breaks a rule`)
  expect(checkSymmetricRange(values).fired).toBe(
    expectation(nudge, 'shows', 'does not show'),
  )
})

// False precision

Given('the session is estimated in {word}', (world: QuickPickleWorld, unit: string) => {
  if (!isEstimationUnit(unit)) throw new Error(`"${unit}" is not an estimation unit`)
  data(world).unit = unit
})

When('the value {float} is entered', (world: QuickPickleWorld, value: number) => {
  data(world).value = value
})

Then('the rounding suggestion {}', (world: QuickPickleWorld, suggestion: string) => {
  const state = data(world)
  expect(
    checkFalsePrecision(required(state, 'value'), required(state, 'unit')).fired,
  ).toBe(expectation(suggestion, 'shows', 'does not show'))
})

// Uncertainty range

Given('the phase {string}', (world: QuickPickleWorld, label: string) => {
  const level = UNCERTAINTY_LEVELS.find((l) => UNCERTAINTY_GUIDANCE[l].label === label)
  if (level === undefined) throw new Error(`No phase is labelled "${label}"`)
  data(world).level = level
})

When('the best case {float} is entered', (world: QuickPickleWorld, best: number) => {
  data(world).best = best
})

When(
  'the range {float} to {float} is entered',
  (world: QuickPickleWorld, best: number, worst: number) => {
    Object.assign(data(world), { best, worst })
  },
)

/** The phase guidance for a range `best` to `worst`, with Likely at Best, or
 *  null for a range that breaks an estimate rule, as the estimate form gives it. */
function guidanceFor(best: number, worst: number, level: UncertaintyLevel) {
  const values = validValues(best, best, worst)
  return values === null ? null : uncertaintyGuidance(values, level)
}

/** The ceiling as the app computes it, so "exactly at" isn't lost to rounding. */
function guidanceCeiling(state: Data): number {
  const best = required(state, 'best')
  const guidance = guidanceFor(best, best, required(state, 'level'))
  if (guidance === null) throw new Error(`No guidance for a best case of ${best}`)
  return guidance.guidanceHigh
}

When(
  'the range {float} to the guidance ceiling is entered',
  (world: QuickPickleWorld, best: number) => {
    const state = data(world)
    state.best = best
    state.worst = guidanceCeiling(state)
  },
)

Then('the guidance ceiling is {float}', (world: QuickPickleWorld, ceiling: number) => {
  expect(guidanceCeiling(data(world))).toBeCloseTo(ceiling, 2)
})

/** The range entered so far, with the phase it is judged against. */
function enteredRange(world: QuickPickleWorld) {
  const state = data(world)
  return {
    best: required(state, 'best'),
    worst: required(state, 'worst'),
    level: required(state, 'level'),
  }
}

function expectGuidance(world: QuickPickleWorld, nudged: boolean): void {
  const { best, worst, level } = enteredRange(world)
  expect(guidanceFor(best, worst, level)).toMatchObject({
    covered: !nudged,
    guard: { fired: nudged },
  })
}

Then('the range gets the narrow-range nudge', (world: QuickPickleWorld) => {
  expectGuidance(world, true)
})

Then('the range gets a calm confirmation', (world: QuickPickleWorld) => {
  expectGuidance(world, false)
})

Then('the range gets no phase guidance', (world: QuickPickleWorld) => {
  const { best, worst, level } = enteredRange(world)
  expect(guidanceFor(best, worst, level)).toBeNull()
})

// Outlier

When('they are compared with each other', () => {
  // The comparison runs per participant in the Then steps; nothing to prepare.
})

function isFlagged(world: QuickPickleWorld, participant: string): boolean {
  const estimates = required(data(world), 'estimates')
  const estimate = estimates.find((e) => e.participantId === participant)
  if (estimate === undefined) throw new Error(`${participant} has no estimate`)
  return checkOutlier(estimate, estimates).fired
}

Then('{word} is flagged', (world: QuickPickleWorld, participant: string) => {
  expect(isFlagged(world, participant)).toBe(true)
})

Then('{word} is not flagged', (world: QuickPickleWorld, participant: string) => {
  expect(isFlagged(world, participant)).toBe(false)
})
