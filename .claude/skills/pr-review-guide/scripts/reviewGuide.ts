import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { mergeBase, readGitDiff, repoRoot } from './changedDiff.ts'
import { renderMapSection } from './changesetMap.ts'
import { escapeUTF8 as esc } from 'entities'
import {
  currentCatalogueNames,
  RISK_LEVELS,
  type Floor,
  type RiskLevel,
} from './reviewFloor.ts'
import { readCodeChanges } from './reviewImports.ts'
import { readSettings } from './reviewSettings.ts'
import { readChangesetMap, type ChangesetMap } from './reviewMap.ts'
import { mapMarks, type MapMarks, type Responsibility } from './reviewMarks.ts'
import type { Section } from './reviewSignals.ts'

// The Review guide, built on request while reviewing a branch. A script writes it, not the
// model: the script takes the higher of the floor and the agent's risk, drops hot spots
// that are not part of the change, adds the facts from the signals, and renders one
// self-contained HTML page that is published as an artifact.
//
//   pnpm review:guide --floor floor.json --signals signals.json --agent agent.json \
//     [--covers <commit>] [--title <page title>]
//
// Prints the HTML page. The inputs are the outputs of `pnpm review:floor`,
// `pnpm review:signals` and the `pr-review-guide:reviewer` agent. The script also reads the
// branch's diff itself for the changeset map, placed by the `map` part of the project's
// `pr-review-guide.yaml`.

export interface HotSpot {
  file: string
  line: number
  /** What the change at the spot is, in a few words. */
  title: string
  /** What the change is and what makes it a hot spot. */
  body: string
  rule: string
  /** How sure the agent is that something is wrong; left out when the agent gave none. */
  verdict?: Verdict
  /** One plain sentence of how the change fails. */
  scenario?: string
  /** The tests that already exercise the spot; an empty list means none does. */
  coveredBy?: string[]
  /** What the agent proposes to do about the spot. */
  action?: Action
  /** What the signals say about the spot; the script writes these, never the agent. */
  facts: string[]
}

/** A hot spot's verdict and its label on the page. */
export const VERDICTS = {
  'defect-suspected': 'Defect suspected',
  'verify-reasoning': 'Reasoning to verify',
  'risk-accepted': 'Risk accepted',
} as const
export type Verdict = keyof typeof VERDICTS

/** A hot spot's proposed next step and its label on the page. */
export const ACTIONS = {
  'fix-now': 'Fix now',
  'follow-up': 'Follow-up',
  leave: 'Leave',
} as const
export type Action = keyof typeof ACTIONS

export interface SkimItem {
  file: string
  why: string
}

export interface EvidenceItem {
  /**
   * `reviewer` is what the agent could not verify; the others are the script's facts.
   * `warning` is the script saying the guide lacks content it was given (dropped hot spots).
   * `not-checked`, `reviewer` and `warning` are shown as "Not verified", the rest is folded.
   */
  kind: 'checked' | 'not-checked' | 'note' | 'reviewer' | 'warning'
  text: string
}

export interface GuideData {
  covers: string
  /** `https://github.com/<owner>/<repo>`, to link a hot spot to the file at `covers`. */
  repoUrl?: string
  risk: RiskLevel
  floor: RiskLevel
  categories: string[]
  hotSpots: HotSpot[]
  skimOnly: SkimItem[]
  /** What each changed file is for, in the agent's words; valid entries only. */
  responsibilities: Responsibility[]
  evidence: EvidenceItem[]
  map?: Section<ChangesetMap>
  /** The agent's answer as marks on the map; only with a map. */
  marks?: MapMarks
}

export interface AgentAnswer {
  risk?: unknown
  categories?: unknown
  hotSpots?: unknown
  skimOnly?: unknown
  responsibilities?: unknown
  notVerified?: unknown
}

export interface GuideInput {
  covers: string
  floor: Floor
  signals: Signals
  agent: AgentAnswer
  /** The category names of the catalogue, to drop names the agent made up. */
  catalogueNames: string[]
  repoUrl?: string
  /** The changeset map; without it the page has no map section. */
  map?: Section<ChangesetMap>
}

/** The parts of the signals output the guide uses; every section may be missing. */
export interface Signals {
  history?: Section<{ since?: string; files?: Array<{ path: string; fixes: number }> }>
  metrics?: Section<{ items: string[] }>
  coverage?: Section<{ checkedFiles: number; uncovered: string[]; notInReport: string[] }>
  dependencies?: Section<{
    changed: unknown[]
    lockfileEntries: string[]
    advisories: Section<{
      items: Array<{ module: string; version: string; severity: string; id: string }>
    }>
  }>
}

const MAX_HOT_SPOTS = 8
const MAX_LISTED = 10
/** Fix commits that make a file worth a note on its hot spots. */
const MIN_FIXES = 2

const higher = (a: RiskLevel, b: RiskLevel) =>
  RISK_LEVELS.indexOf(a) >= RISK_LEVELS.indexOf(b) ? a : b

// Agent text is put on one line; the renderer escapes it for HTML.
const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim()
const isText = (value: unknown): value is string =>
  typeof value === 'string' && oneLine(value) !== ''
const isKeyOf = <T extends object>(table: T, value: unknown): value is keyof T =>
  typeof value === 'string' && Object.hasOwn(table, value)

/** The optional verdict, scenario, coverage and action of a hot spot; a bad field is left out. */
function triageOf(spot: Record<string, unknown>): Partial<HotSpot> {
  const { verdict, scenario, coveredBy, action } = spot
  return {
    ...(isKeyOf(VERDICTS, verdict) ? { verdict } : {}),
    ...(isText(scenario) ? { scenario: oneLine(scenario) } : {}),
    // Only a list that was empty says "no test"; one of blank entries says nothing.
    ...(Array.isArray(coveredBy) && (coveredBy.length === 0 || coveredBy.some(isText))
      ? { coveredBy: coveredBy.filter(isText).map(oneLine) }
      : {}),
    ...(isKeyOf(ACTIONS, action) ? { action } : {}),
  }
}

// --- the agent's answer ---------------------------------------------------------------

/** Reads the agent's reply: one fenced `json` block, or bare JSON. */
export function parseAgentAnswer(reply: string): AgentAnswer {
  const fenced = /```json\s*\n([\s\S]*?)```/.exec(reply)
  const text = fenced ? (fenced[1] ?? '') : reply
  let value: unknown
  try {
    value = JSON.parse(text)
  } catch (error) {
    throw new Error('The agent answer is not valid JSON', { cause: error })
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('The agent answer is not a JSON object')
  }
  return value as AgentAnswer
}

// --- evidence from the signals --------------------------------------------------------

function listed(items: string[]): string {
  const shown = items.slice(0, MAX_LISTED).join(', ')
  return items.length > MAX_LISTED
    ? `${shown} and ${items.length - MAX_LISTED} more`
    : shown
}

/** What the scripts measured, in the words the guide shows. Never invents a result. */
export function evidenceFromSignals(signals: Signals): EvidenceItem[] {
  const out: EvidenceItem[] = []
  const { coverage, dependencies, history, metrics } = signals

  if (!coverage) {
    out.push({ kind: 'not-checked', text: 'Changed-line coverage: no signal given' })
  } else if (coverage.status === 'not available') {
    out.push({
      kind: 'not-checked',
      text: `Changed-line coverage: ${oneLine(coverage.reason)}`,
    })
  } else if (coverage.checkedFiles === 0) {
    out.push({ kind: 'note', text: 'Changed-line coverage: no source file changed' })
  } else {
    out.push(
      coverage.uncovered.length === 0
        ? {
            kind: 'checked',
            text: `Changed-line coverage: every changed line ran in ${coverage.checkedFiles} source file(s)`,
          }
        : {
            kind: 'checked',
            text: `Changed-line coverage: ${coverage.uncovered.length} changed line(s) never ran: ${listed(coverage.uncovered)}`,
          },
    )
    if (coverage.notInReport.length > 0) {
      out.push({
        kind: 'not-checked',
        text: `Changed-line coverage: no data for ${listed(coverage.notInReport)}`,
      })
    }
  }

  if (!dependencies) {
    out.push({ kind: 'not-checked', text: 'Dependencies: no signal given' })
  } else if (dependencies.status === 'not available') {
    out.push({
      kind: 'not-checked',
      text: `Dependencies: ${oneLine(dependencies.reason)}`,
    })
  } else if (
    dependencies.changed.length === 0 &&
    dependencies.lockfileEntries.length === 0
  ) {
    out.push({ kind: 'note', text: 'Dependencies: none changed' })
  } else if (dependencies.advisories.status === 'not available') {
    out.push({
      kind: 'not-checked',
      text: `Dependency audit: ${oneLine(dependencies.advisories.reason)}`,
    })
  } else if (dependencies.advisories.items.length === 0) {
    out.push({
      kind: 'checked',
      text: 'Dependency audit: no advisory for the added versions',
    })
  } else {
    const hits = dependencies.advisories.items.map(
      (a) => `${a.module}@${a.version} (${a.severity}, ${a.id})`,
    )
    out.push({ kind: 'checked', text: `Dependency audit: ${listed(hits)}` })
  }

  if (history?.status === 'not available') {
    out.push({ kind: 'not-checked', text: `File history: ${oneLine(history.reason)}` })
  }
  if (metrics?.status === 'not available') {
    out.push({
      kind: 'not-checked',
      text: `Metrics hotspots: ${oneLine(metrics.reason)}`,
    })
  } else if (metrics?.status === 'ok' && metrics.items.length > 0) {
    out.push({
      kind: 'note',
      text: `Metrics hotspots: ${listed(metrics.items.map(oneLine))}`,
    })
  }
  return out
}

/** What the signals say about one changed line, in the words the guide shows. */
function factsFor(file: string, line: number, signals: Signals): string[] {
  const facts: string[] = []
  const { coverage, history } = signals
  if (coverage?.status === 'ok' && coverage.uncovered.includes(`${file}:${line}`)) {
    facts.push('No test runs this line')
  }
  if (history?.status === 'ok') {
    const fixes = history.files?.find((f) => f.path === file)?.fixes ?? 0
    if (fixes >= MIN_FIXES) {
      facts.push(
        `${fixes} fix commits in the last ${oneLine(history.since ?? '6 months')}`,
      )
    }
  }
  return facts
}

// --- building the guide ---------------------------------------------------------------

/** The guide data: the script's facts, with the agent's judgment kept inside the rules. */
export function buildGuide(input: GuideInput): GuideData {
  const { floor, agent } = input
  const evidence = evidenceFromSignals(input.signals)
  const note = (text: string) => evidence.push({ kind: 'note', text })
  const warn = (text: string) => evidence.push({ kind: 'warning', text })
  if (input.map?.status === 'not available') {
    evidence.push({ kind: 'not-checked', text: `Changeset map: ${input.map.reason}` })
  }

  let agentRisk: RiskLevel = floor.floor
  if (RISK_LEVELS.includes(agent.risk as RiskLevel)) {
    agentRisk = agent.risk as RiskLevel
  } else {
    note('The reviewer gave no valid risk level, so the floor stands')
  }
  const risk = higher(floor.floor, agentRisk)
  if (RISK_LEVELS.indexOf(agentRisk) < RISK_LEVELS.indexOf(floor.floor)) {
    note(
      `The reviewer rated the change ${agentRisk}, below the floor ${floor.floor}; the floor stands`,
    )
  }

  const known = new Set(input.catalogueNames)
  const named = Array.isArray(agent.categories)
    ? agent.categories.filter((c): c is string => typeof c === 'string')
    : []
  const unknown = named.filter((c) => !known.has(c))
  if (unknown.length > 0)
    note(`Dropped categories not in the catalogue: ${unknown.join(', ')}`)
  const categories = [
    ...new Set([
      ...floor.categories.map((c) => c.name),
      ...named.filter((c) => known.has(c)),
    ]),
  ]

  const changedLines = floor.changedLines
  const rawSpots = Array.isArray(agent.hotSpots) ? (agent.hotSpots as unknown[]) : []
  const spots: HotSpot[] = []
  for (const raw of rawSpots) {
    const spot = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<
      string,
      unknown
    >
    const { file, line, title, body, rule } = spot
    if (
      isText(file) &&
      typeof line === 'number' &&
      Object.hasOwn(changedLines, file) &&
      changedLines[file]?.includes(line) &&
      isText(title) &&
      isText(body)
    ) {
      spots.push({
        file,
        line,
        title: oneLine(title),
        body: oneLine(body),
        rule: isText(rule) ? oneLine(rule) : 'general',
        ...triageOf(spot),
        facts: factsFor(file, line, input.signals),
      })
    }
  }
  const dropped = rawSpots.length - spots.length
  if (dropped > 0)
    warn(
      `Dropped ${dropped} hot spot(s) that are not a changed line of the change or have no title or body`,
    )
  if (spots.length > MAX_HOT_SPOTS) {
    warn(`Showing ${MAX_HOT_SPOTS} of ${spots.length} hot spots`)
  }

  const skim: SkimItem[] = []
  for (const raw of Array.isArray(agent.skimOnly) ? (agent.skimOnly as unknown[]) : []) {
    const item = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<
      string,
      unknown
    >
    if (isText(item.file) && isText(item.why)) {
      skim.push({ file: item.file, why: oneLine(item.why) })
    }
  }

  const responsibilities: Responsibility[] = []
  const raw = Array.isArray(agent.responsibilities)
    ? (agent.responsibilities as unknown[])
    : []
  for (const entry of raw) {
    const item = (typeof entry === 'object' && entry !== null ? entry : {}) as Record<
      string,
      unknown
    >
    if (
      isText(item.file) &&
      isText(item.text) &&
      !responsibilities.some((r) => r.file === item.file)
    ) {
      responsibilities.push({ file: item.file, text: oneLine(item.text) })
    }
  }

  const gaps = Array.isArray(agent.notVerified) ? (agent.notVerified as unknown[]) : []
  for (const text of gaps) {
    if (isText(text)) evidence.push({ kind: 'reviewer', text: oneLine(text) })
  }

  const data: GuideData = {
    covers: input.covers,
    ...(input.repoUrl ? { repoUrl: input.repoUrl } : {}),
    risk,
    floor: floor.floor,
    categories,
    hotSpots: spots.slice(0, MAX_HOT_SPOTS),
    skimOnly: skim,
    responsibilities,
    evidence,
    ...(input.map ? { map: input.map } : {}),
    ...(input.map?.status === 'ok'
      ? {
          marks: mapMarks(
            input.map,
            spots.slice(0, MAX_HOT_SPOTS),
            skim,
            responsibilities,
          ),
        }
      : {}),
  }
  return data
}

// --- rendering ------------------------------------------------------------------------

const code = (text: string) => `<code>${esc(text)}</code>`
const evidenceLine = (e: EvidenceItem) =>
  `${{ checked: 'Checked', 'not-checked': 'Not checked', note: 'Note', reviewer: 'Reviewer note', warning: 'Warning' }[e.kind]}: ${e.text}`

const FULL_SHA = /^[0-9a-f]{40}$/

/** Percent-encodes a path for a link, parentheses included. */
const encodePath = (path: string) =>
  path
    .split('/')
    .map((part) =>
      encodeURIComponent(part).replace(
        /[()]/g,
        (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
      ),
    )
    .join('/')

// The page styles, inlined so the page stays self-contained.
const STYLE = readFileSync(join(import.meta.dirname, 'reviewGuide.css'), 'utf8')

function htmlSpot(s: HotSpot, data: GuideData, n: number): string {
  const place = code(`${s.file}:${s.line}`)
  const reference =
    data.repoUrl && FULL_SHA.test(data.covers)
      ? `<a href="${esc(`${data.repoUrl}/blob/${data.covers}/${encodePath(s.file)}#L${s.line}`)}">${place}</a>`
      : place
  // A hot spot on a file the map draws gets a button that shows its box there.
  const show = data.marks?.spots[s.file]
    ? ` · <button type="button" class="show-on-map" data-path="${esc(s.file)}">Show on map<span class="sr">: ${esc(s.file)}</span></button>`
    : ''
  return [
    `<li class="spot"><span class="spot-num"><span class="sr">Hot spot </span>${n}</span>`,
    `<p class="title">${s.verdict ? `<span class="verdict verdict-${s.verdict}">${VERDICTS[s.verdict]}</span> ` : ''}${esc(s.title)}</p>`,
    `<p>${esc(s.body)}</p>`,
    ...(s.scenario ? [`<p><strong>How it fails:</strong> ${esc(s.scenario)}</p>`] : []),
    ...(s.coveredBy
      ? [
          `<p><strong>Covered by:</strong> ${s.coveredBy.length > 0 ? s.coveredBy.map(code).join(', ') : 'no test'}</p>`,
        ]
      : []),
    ...(s.action ? [`<p><strong>Next step:</strong> ${ACTIONS[s.action]}</p>`] : []),
    `<p>${reference} · ${esc(s.rule)}${show}</p>`,
    ...(s.facts.length > 0
      ? [`<p class="facts">Facts: ${s.facts.map(esc).join(' · ')}</p>`]
      : []),
    '</li>',
  ].join('\n')
}

/** The guide as one self-contained HTML page: title, style and content, for an artifact. */
export function renderHtml(data: GuideData, title = 'Review guide'): string {
  const raised = data.risk !== data.floor ? `, raised from the floor ${data.floor}` : ''
  const names =
    data.categories.length > 0
      ? data.categories.map(code).join(', ')
      : 'no category matched'
  const gaps = data.evidence.filter(
    (e) => e.kind === 'not-checked' || e.kind === 'reviewer' || e.kind === 'warning',
  )
  const checked = data.evidence.filter((e) => e.kind === 'checked' || e.kind === 'note')
  const list = (items: string[], empty: string) =>
    items.length === 0
      ? `<p class="muted">${empty}</p>`
      : `<ul class="plain">\n${items.map((i) => `<li>${i}</li>`).join('\n')}\n</ul>`

  return [
    `<title>${esc(title)}</title>`,
    `<style>${STYLE}</style>`,
    '<main>',
    `<h1>${esc(title)}</h1>`,
    `<p class="muted">Covers ${code(data.covers.slice(0, 7))}</p>`,
    '<h2>Risk</h2>',
    `<p><span class="badge risk-${data.risk}">${data.risk}</span>${esc(raised)} — ${names}</p>`,
    ...(data.map?.status === 'ok' ? [renderMapSection(data.map, data.marks)] : []),
    '<h2>Hot spots</h2>',
    data.hotSpots.length === 0
      ? '<p class="muted">None.</p>'
      : `<ol class="spots">\n${data.hotSpots.map((s, i) => htmlSpot(s, data, i + 1)).join('\n')}\n</ol>`,
    '<h2>Skim only</h2>',
    list(
      data.skimOnly.map((s) => `${code(s.file)} — ${esc(s.why)}`),
      'None.',
    ),
    '<h2>Not verified</h2>',
    list(
      gaps.map((e) => esc(e.text)),
      'Nothing flagged.',
    ),
    ...(checked.length > 0
      ? [
          '<details>',
          '<summary>Checked by the scripts</summary>',
          list(
            checked.map((e) => esc(evidenceLine(e))),
            '',
          ),
          '</details>',
        ]
      : []),
    '</main>',
  ].join('\n')
}

/** The GitHub address of a remote (https or ssh form), or undefined for any other host. */
export function githubUrl(remote: string): string | undefined {
  const match =
    /^(?:https:\/\/(?:[^@/]+@)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(
      remote.trim(),
    )
  return match ? `https://github.com/${match[1]}/${match[2]}` : undefined
}

/** The GitHub address of the `origin` remote, or undefined when there is none or it is elsewhere. */
export function originUrl(cwd: string): string | undefined {
  try {
    return githubUrl(
      execFileSync('git', ['remote', 'get-url', 'origin'], {
        cwd,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }),
    )
  } catch {
    // No origin remote: the references stay plain text.
    return undefined
  }
}

// --- run ------------------------------------------------------------------------------

function option(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`)
  const value = process.argv[index + 1]
  return index < 0 || value === undefined || value.startsWith('--') ? undefined : value
}

function required(name: string): string {
  const path = option(name)
  if (!path) throw new Error(`Missing --${name} <file>`)
  return path
}

function readJson(name: string): unknown {
  return JSON.parse(readFileSync(required(name), 'utf8'))
}

function main() {
  const cwd = repoRoot()
  // The floor output also says since which commit it looked, when it was given one.
  const floor = readJson('floor') as Floor & { since?: string | null }
  const signals = readJson('signals') as Signals
  const agent = parseAgentAnswer(readFileSync(required('agent'), 'utf8'))
  const covers =
    option('covers') ??
    execFileSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).trim()
  const catalogueNames = currentCatalogueNames(floor.base, cwd)

  const repoUrl = originUrl(cwd)
  // The map's files and its import arrows are read against the same commit.
  const from = floor.since ?? mergeBase(cwd)
  const map = readChangesetMap(
    () => readGitDiff({ cwd, from }).files,
    readSettings(floor.base, cwd).map,
    (files) =>
      readCodeChanges(
        cwd,
        from,
        new Map(files.flatMap((f) => (f.oldPath ? [[f.oldPath, f.path] as const] : []))),
        new Set(files.map((f) => f.path)),
      ),
  )
  const data = buildGuide({ covers, floor, signals, agent, catalogueNames, repoUrl, map })
  process.stdout.write(renderHtml(data, option('title')) + '\n')
}

if (process.argv[1] === import.meta.filename) {
  try {
    main()
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  }
}
