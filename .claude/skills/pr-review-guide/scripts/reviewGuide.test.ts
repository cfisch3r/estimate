// @vitest-environment node
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { Floor } from './reviewFloor.ts'
import {
  buildGuide,
  evidenceFromSignals,
  githubUrl,
  originUrl,
  parseAgentAnswer,
  renderHtml,
  type AgentAnswer,
  type GuideData,
  type GuideInput,
  type Signals,
} from './reviewGuide.ts'
import type { ChangesetMap } from './reviewMap.ts'

// The guide script holds the rules that the agent's prompt only asks for: the risk is the
// higher of the floor and the agent's, hot spots must be lines of the change, and the
// page the reader sees is rendered from that data with all text escaped.
const NAMES = ['domain-math', 'wire-contract', 'guardrail-weakened', 'mechanical']

const floor = (risk: Floor['floor'], categories: string[], files: string[]): Floor => ({
  base: 'origin/main',
  floor: risk,
  categories: categories.map((name) => ({ name, minRisk: risk, files, diffChecks: [] })),
  changedFiles: files,
  changedLines: Object.fromEntries(
    files.map((f) => [f, Array.from({ length: 30 }, (_, i) => i + 1)]),
  ),
})

const okSignals: Signals = {
  history: { status: 'ok' },
  metrics: { status: 'ok', items: [] },
  coverage: { status: 'ok', checkedFiles: 1, uncovered: [], notInReport: [] },
  dependencies: {
    status: 'ok',
    changed: [],
    lockfileEntries: [],
    advisories: { status: 'ok', items: [] },
  },
}

const spot = {
  file: 'src/domain/a.ts',
  line: 7,
  title: 'Rounds the wrong way',
  body: 'The value is rounded down where it should round up.',
  rule: 'domain-math',
}

function build(overrides: Partial<GuideInput> & { agent?: AgentAnswer } = {}): GuideData {
  return buildGuide({
    covers: 'a'.repeat(40),
    floor: floor('high', ['domain-math'], ['src/domain/a.ts', 'docs/x.md']),
    signals: okSignals,
    agent: { risk: 'high', categories: ['domain-math'], hotSpots: [spot] },
    catalogueNames: NAMES,
    ...overrides,
  })
}

describe('risk and categories', () => {
  it('raises the risk above the floor and says so', () => {
    const data = build({ agent: { risk: 'critical' } })
    expect(data.risk).toBe('critical')
    expect(renderHtml(data)).toContain('>critical</span>, raised from the floor high')
  })

  it('never goes below the floor, and notes it', () => {
    const data = build({ agent: { risk: 'low' } })
    expect(data.risk).toBe('high')
    expect(data.evidence).toContainEqual({
      kind: 'note',
      text: 'The reviewer rated the change low, below the floor high; the floor stands',
    })
  })

  it.each([undefined, 'severe', 3])('keeps the floor for the invalid risk %s', (risk) => {
    const data = build({ agent: { risk } })
    expect(data.risk).toBe('high')
    expect(data.evidence.some((e) => e.text.includes('no valid risk level'))).toBe(true)
  })

  it('unions the floor categories with the known ones the agent added', () => {
    const data = build({
      agent: { risk: 'high', categories: ['wire-contract', 'made-up'] },
    })
    expect(data.categories).toEqual(['domain-math', 'wire-contract'])
    expect(data.evidence).toContainEqual({
      kind: 'note',
      text: 'Dropped categories not in the catalogue: made-up',
    })
  })

  it('keeps a floor category the agent left out', () => {
    expect(build({ agent: { risk: 'high', categories: [] } }).categories).toEqual([
      'domain-math',
    ])
  })

  it('says so when no category matched', () => {
    const data = build({ floor: floor('low', [], ['src/x.ts']), agent: { risk: 'low' } })
    expect(renderHtml(data)).toContain('>low</span> — no category matched')
  })
})

describe('hot spots', () => {
  const dropped = (hotSpots: unknown[]) => build({ agent: { risk: 'high', hotSpots } })

  it('keeps a valid spot and defaults a missing rule to general', () => {
    const data = dropped([{ ...spot, rule: '' }])
    expect(data.hotSpots).toEqual([{ ...spot, rule: 'general', facts: [] }])
  })

  it.each([
    ['a file that is not in the change', { ...spot, file: 'src/other.ts' }],
    ['a line that is not a positive integer', { ...spot, line: 0 }],
    ['a line the change did not touch', { ...spot, line: 99 }],
    ['a file the change did not touch', { ...spot, file: 'constructor' }],
    ['a fractional line', { ...spot, line: 1.5 }],
    ['a line given as text', { ...spot, line: '7' }],
    ['an empty title', { ...spot, title: '  ' }],
    ['an empty body', { ...spot, body: '' }],
    ['no title', { ...spot, title: undefined }],
    ['something that is not an object', 'src/domain/a.ts:7'],
  ])('drops a spot with %s and notes it', (_label, bad) => {
    const data = dropped([bad])
    expect(data.hotSpots).toEqual([])
    expect(data.evidence).toContainEqual({
      kind: 'warning',
      text: 'Dropped 1 hot spot(s) that are not a changed line of the change or have no title or body',
    })
  })

  it('shows at most eight, in the agent order', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ ...spot, line: i + 1 }))
    const data = dropped(many)
    expect(data.hotSpots.map((s) => s.line)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
    expect(data.evidence).toContainEqual({
      kind: 'warning',
      text: 'Showing 8 of 10 hot spots',
    })
  })

  it('puts a multi-line body on one line', () => {
    expect(dropped([{ ...spot, body: 'a\n\nb   c' }]).hotSpots[0]?.body).toBe('a b c')
  })
})

describe('hot spot verdict, scenario, coverage and action', () => {
  const triaged = {
    ...spot,
    verdict: 'defect-suspected',
    scenario: 'An estimate of 2.5\ndays shows as 2.',
    coveredBy: ['src/domain/a.test.ts › rounds half up', '  '],
    action: 'fix-now',
  }
  const one = (raw: object) =>
    build({ agent: { risk: 'high', hotSpots: [raw] } }).hotSpots[0]

  it('keeps the four fields, the scenario on one line and only non-empty tests', () => {
    expect(one(triaged)).toMatchObject({
      verdict: 'defect-suspected',
      scenario: 'An estimate of 2.5 days shows as 2.',
      coveredBy: ['src/domain/a.test.ts › rounds half up'],
      action: 'fix-now',
    })
  })

  it('keeps an empty coveredBy list, which says no test covers the spot', () => {
    expect(one({ ...triaged, coveredBy: [] })?.coveredBy).toEqual([])
  })

  it('leaves out a coveredBy list of only blank entries rather than claim no test', () => {
    expect(one({ ...triaged, coveredBy: ['  ', ''] })).not.toHaveProperty('coveredBy')
  })

  it('keeps the spot but leaves out a field that is missing or not a known value', () => {
    const kept = one({
      ...triaged,
      verdict: 'bug',
      scenario: 3,
      coveredBy: 'a',
      action: 'later',
    })
    expect(kept).toBeDefined()
    expect(kept).not.toHaveProperty('verdict')
    expect(kept).not.toHaveProperty('scenario')
    expect(kept).not.toHaveProperty('coveredBy')
    expect(kept).not.toHaveProperty('action')
  })

  it('renders the verdict before the title, then how it fails, what covers it and the next step', () => {
    const html = renderHtml(build({ agent: { risk: 'high', hotSpots: [triaged] } }))
    expect(html).toContain(
      '<p class="title"><span class="verdict verdict-defect-suspected">Defect suspected</span> Rounds the wrong way</p>',
    )
    expect(html).toContain(
      '<p><strong>How it fails:</strong> An estimate of 2.5 days shows as 2.</p>',
    )
    expect(html).toContain(
      '<p><strong>Covered by:</strong> <code>src/domain/a.test.ts › rounds half up</code></p>',
    )
    expect(html).toContain('<p><strong>Next step:</strong> Fix now</p>')
  })

  it('says plainly when no test covers the spot', () => {
    const html = renderHtml(
      build({ agent: { risk: 'high', hotSpots: [{ ...triaged, coveredBy: [] }] } }),
    )
    expect(html).toContain('<p><strong>Covered by:</strong> no test</p>')
  })

  it.each([
    ['verify-reasoning', 'leave', 'Reasoning to verify', 'Leave'],
    ['risk-accepted', 'follow-up', 'Risk accepted', 'Follow-up'],
  ])('labels %s and %s', (verdict, action, verdictLabel, actionLabel) => {
    const html = renderHtml(
      build({ agent: { risk: 'high', hotSpots: [{ ...triaged, verdict, action }] } }),
    )
    expect(html).toContain(`">${verdictLabel}</span>`)
    expect(html).toContain(`<strong>Next step:</strong> ${actionLabel}</p>`)
  })

  it('renders a spot without the fields as before', () => {
    const html = renderHtml(build())
    expect(html).toContain('<p class="title">Rounds the wrong way</p>')
    expect(html).not.toContain('How it fails')
    expect(html).not.toContain('Covered by')
    expect(html).not.toContain('Next step')
  })
})

describe('skim only and agent notes', () => {
  it('keeps valid skim items and agent notes, in that order after the script facts', () => {
    const data = build({
      agent: {
        risk: 'high',
        skimOnly: [{ file: 'docs/x.md', why: 'Text follows the code.' }, { file: 'x' }],
        notVerified: ['Read the callers.', '', 7],
      },
    })
    expect(data.skimOnly).toEqual([{ file: 'docs/x.md', why: 'Text follows the code.' }])
    expect(data.evidence.at(-1)).toEqual({ kind: 'reviewer', text: 'Read the callers.' })
    expect(data.evidence.filter((e) => e.text === 'Read the callers.')).toHaveLength(1)
  })
})

describe('responsibilities', () => {
  it('keeps valid entries on one line and drops the rest', () => {
    const data = build({
      agent: {
        risk: 'high',
        responsibilities: [
          { file: 'a.ts', text: 'Line\nnext' },
          { file: '', text: 'x' },
          { file: 'b.ts' },
          'nope',
          { file: 'a.ts', text: 'second' },
        ],
      },
    })
    expect(data.responsibilities).toEqual([{ file: 'a.ts', text: 'Line next' }])
  })

  it('gives none when the field is missing or not a list', () => {
    expect(build().responsibilities).toEqual([])
    expect(build({ agent: { responsibilities: 'x' } }).responsibilities).toEqual([])
  })
})

describe('evidence from the signals', () => {
  it('reports what ran and what did not', () => {
    const evidence = evidenceFromSignals({
      ...okSignals,
      coverage: {
        status: 'ok',
        checkedFiles: 2,
        uncovered: ['a.ts:3', 'a.ts:4'],
        notInReport: ['b.ts'],
      },
      dependencies: {
        status: 'ok',
        changed: [{}],
        lockfileEntries: ['yaml@2.9.1'],
        advisories: {
          status: 'ok',
          items: [{ module: 'yaml', version: '2.9.1', severity: 'high', id: 'GHSA-1' }],
        },
      },
      metrics: { status: 'ok', items: ['src/a.ts: big'] },
    })
    expect(evidence).toEqual([
      {
        kind: 'checked',
        text: 'Changed-line coverage: 2 changed line(s) never ran: a.ts:3, a.ts:4',
      },
      { kind: 'not-checked', text: 'Changed-line coverage: no data for b.ts' },
      { kind: 'checked', text: 'Dependency audit: yaml@2.9.1 (high, GHSA-1)' },
      { kind: 'note', text: 'Metrics hotspots: src/a.ts: big' },
    ])
  })

  it('says every changed line ran, and nothing to check when no source changed', () => {
    expect(evidenceFromSignals(okSignals)[0]).toEqual({
      kind: 'checked',
      text: 'Changed-line coverage: every changed line ran in 1 source file(s)',
    })
    const none = evidenceFromSignals({
      ...okSignals,
      coverage: { status: 'ok', checkedFiles: 0, uncovered: [], notInReport: [] },
    })
    expect(none[0]?.text).toBe('Changed-line coverage: no source file changed')
  })

  it('lists a section that is not available as not checked', () => {
    const unavailable = {
      status: 'not available',
      reason: 'the coverage run took\nlonger than 120s',
    } as const
    const evidence = evidenceFromSignals({
      coverage: unavailable,
      dependencies: { status: 'not available', reason: 'git failed' },
      history: { status: 'not available', reason: 'no main' },
      metrics: { status: 'not available', reason: 'no main' },
    })
    expect(evidence.map((e) => e.kind)).toEqual([
      'not-checked',
      'not-checked',
      'not-checked',
      'not-checked',
    ])
    expect(evidence[0]?.text).toBe(
      'Changed-line coverage: the coverage run took longer than 120s',
    )
  })

  it('names a dependency audit that could not run while the diff is known', () => {
    const evidence = evidenceFromSignals({
      dependencies: {
        status: 'ok',
        changed: [{}],
        lockfileEntries: [],
        advisories: { status: 'not available', reason: 'offline' },
      },
    })
    expect(evidence).toContainEqual({
      kind: 'not-checked',
      text: 'Dependency audit: offline',
    })
  })

  it('does not claim a check when a signal was not given', () => {
    expect(evidenceFromSignals({}).map((e) => e.kind)).toEqual([
      'not-checked',
      'not-checked',
    ])
  })

  it('reports no dependency change', () => {
    expect(evidenceFromSignals(okSignals)).toContainEqual({
      kind: 'note',
      text: 'Dependencies: none changed',
    })
  })
})

const REPO = 'https://github.com/someone/estimate'
const page = (overrides: Partial<GuideInput> & { agent?: AgentAnswer } = {}) =>
  renderHtml(build(overrides))

describe('rendering the page', () => {
  it('renders the four parts, the covered commit and the title', () => {
    const html = renderHtml(
      build({
        agent: {
          risk: 'high',
          hotSpots: [spot],
          skimOnly: [{ file: 'docs/x.md', why: 'Text.' }],
        },
      }),
      'Review guide PR 7',
    )
    expect(html).toContain('<title>Review guide PR 7</title>')
    expect(html).toContain('<h1>Review guide PR 7</h1>')
    expect(html).toContain('Covers <code>aaaaaaa</code>')
    expect(html).toContain(
      '<span class="badge risk-high">high</span> — <code>domain-math</code>',
    )
    expect(html).toContain('<p class="title">Rounds the wrong way</p>')
    expect(html).toContain('<p>The value is rounded down where it should round up.</p>')
    expect(html).toContain('<p><code>src/domain/a.ts:7</code> · domain-math</p>')
    expect(html).toContain('<li><code>docs/x.md</code> — Text.</li>')
    expect(html).toContain('<h2>Not verified</h2>\n<p class="muted">Nothing flagged.</p>')
    expect(html).toContain('<summary>Checked by the scripts</summary>')
  })

  it('says the risk was raised above the floor', () => {
    const html = page({ agent: { risk: 'critical' } })
    expect(html).toContain('risk-critical">critical</span>, raised from the floor high')
  })

  it('says None for empty parts and names a change without a category', () => {
    const html = page({
      agent: { risk: 'low' },
      floor: floor('low', [], ['docs/x.md']),
      signals: {},
    })
    expect(html).toContain('<h2>Hot spots</h2>\n<p class="muted">None.</p>')
    expect(html).toContain('<h2>Skim only</h2>\n<p class="muted">None.</p>')
    expect(html).toContain('no category matched')
  })

  it('escapes agent text so it cannot add markup', () => {
    const nasty = {
      ...spot,
      title: '<img src=x onerror=1>',
      body: 'Ends the comment --> and opens <script>alert(1)</script> & "quotes"',
      rule: 'a`b<i>',
    }
    const html = page({
      agent: {
        risk: 'high',
        hotSpots: [nasty],
        skimOnly: [{ file: 'docs/<x>.md', why: '</li><b>done</b>' }],
        notVerified: ['<!-- note --!> <b>bold</b>'],
      },
    })
    const body = html.slice(html.indexOf('<main>'))
    expect(body).not.toMatch(/<(script|img|b|i)\b/)
    expect(body).toContain(
      '&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;quotes&quot;',
    )
    expect(body).toContain('docs/&lt;x&gt;.md')
    expect(body).toContain('&lt;!-- note --!&gt; &lt;b&gt;bold&lt;/b&gt;')
  })

  it('escapes the title', () => {
    expect(renderHtml(build(), '<b>x</b>')).toContain(
      '<title>&lt;b&gt;x&lt;/b&gt;</title>',
    )
  })

  // Each colour is written once with light-dark(); color-scheme picks the side: the
  // system's by default, the one data-theme forces when the viewer sets it.
  it('has light and dark colours, a forced theme and a body background', () => {
    const html = page()
    expect(html).toMatch(/:root\s*\{[^}]*color-scheme:\s*light dark/)
    expect(html).toMatch(/:root\[data-theme=["']light["']\]\s*\{\s*color-scheme:\s*light/)
    expect(html).toMatch(/:root\[data-theme=["']dark["']\]\s*\{\s*color-scheme:\s*dark/)
    expect(html).toMatch(/--bg:\s*light-dark\(#ffffff,\s*#0d1117\)/)
    expect(html).toMatch(/background:\s*var\(--bg\)/)
  })
})

describe('facts on hot spots', () => {
  const withSignals = (signals: Signals) => build({ signals }).hotSpots[0]?.facts

  it('says when no test runs the line', () => {
    expect(
      withSignals({
        ...okSignals,
        coverage: {
          status: 'ok',
          checkedFiles: 1,
          uncovered: ['src/domain/a.ts:7'],
          notInReport: [],
        },
      }),
    ).toEqual(['No test runs this line'])
  })

  it('says nothing about a line the coverage signal does not list', () => {
    expect(withSignals(okSignals)).toEqual([])
    expect(withSignals({})).toEqual([])
  })

  it('reports fix commits from two up', () => {
    const history = (fixes: number): Signals => ({
      history: {
        status: 'ok',
        since: '6 months',
        files: [{ path: 'src/domain/a.ts', fixes }],
      },
    })
    expect(withSignals(history(2))).toEqual(['2 fix commits in the last 6 months'])
    expect(withSignals(history(1))).toEqual([])
  })

  it('shows the facts under the reference, joined with a dot', () => {
    const html = page({
      signals: {
        coverage: {
          status: 'ok',
          checkedFiles: 1,
          uncovered: ['src/domain/a.ts:7'],
          notInReport: [],
        },
        history: { status: 'ok', files: [{ path: 'src/domain/a.ts', fixes: 3 }] },
      },
    })
    expect(html).toContain(
      '<p class="facts">Facts: No test runs this line · 3 fix commits in the last 6 months</p>',
    )
  })
})

describe('not verified', () => {
  it('lists the script gaps and the agent gaps, and folds the checked facts', () => {
    const html = page({
      signals: {
        ...okSignals,
        coverage: { status: 'not available', reason: 'timed out' },
      },
      agent: {
        risk: 'high',
        notVerified: ['Behaviour with an older peer is untested.'],
      },
    })
    expect(html).toContain(
      '<h2>Not verified</h2>\n<ul class="plain">\n<li>Changed-line coverage: timed out</li>\n<li>Behaviour with an older peer is untested.</li>\n</ul>\n<details>',
    )
    expect(html).toContain('<li>Note: Dependencies: none changed</li>')
    expect(html).not.toContain('Reviewer note')
  })

  it('says nothing is flagged and adds no folded block when there is nothing to show', () => {
    const quiet = build({ agent: { risk: 'high' } })
    quiet.evidence = []
    const html = renderHtml(quiet)
    expect(html).toContain('Nothing flagged.')
    expect(html).not.toContain('<details>')
  })

  it('ignores the old evidenceNotes field', () => {
    const data = build({
      agent: { risk: 'high', evidenceNotes: ['Read the callers.'] } as AgentAnswer,
    })
    expect(data.evidence.some((e) => e.text === 'Read the callers.')).toBe(false)
  })

  it('shows dropped hot spots under Not verified, not in the folded block', () => {
    const html = page({ agent: { risk: 'high', hotSpots: [{ ...spot, line: 99 }] } })
    const [shown, folded] = html.split('<details>')
    expect(shown).toContain('<li>Dropped 1 hot spot(s)')
    expect(folded).not.toContain('Dropped 1 hot spot(s)')
  })
})

describe('the reference link', () => {
  const linked = (file: string) =>
    page({
      repoUrl: REPO,
      floor: floor('high', ['domain-math'], [file]),
      agent: { risk: 'high', hotSpots: [{ ...spot, file }] },
    })

  it('links to the file at the covered commit and the line', () => {
    expect(linked('src/domain/a.ts')).toContain(
      `<a href="${REPO}/blob/${'a'.repeat(40)}/src/domain/a.ts#L7"><code>src/domain/a.ts:7</code></a> · domain-math`,
    )
  })

  it('encodes spaces, quotes and parentheses so the link cannot end early', () => {
    const html = linked('src/my file (1) "x".ts')
    expect(html).toContain(
      `/blob/${'a'.repeat(40)}/src/my%20file%20%281%29%20%22x%22.ts#L7"`,
    )
  })

  it('writes plain text when there is no GitHub address', () => {
    const html = page()
    expect(html).toContain('<p><code>src/domain/a.ts:7</code> · domain-math</p>')
    expect(html).not.toContain('<a ')
  })

  it('writes plain text when the covered commit is not a full commit ID', () => {
    const html = page({ covers: 'main', repoUrl: REPO })
    expect(html).toContain('<p><code>src/domain/a.ts:7</code> · domain-math</p>')
    expect(html).not.toContain('<a ')
  })
})

describe('githubUrl', () => {
  it.each([
    ['https://github.com/cfisch3r/estimate.git', 'https://github.com/cfisch3r/estimate'],
    ['https://github.com/cfisch3r/estimate', 'https://github.com/cfisch3r/estimate'],
    [
      'https://user@github.com/cfisch3r/estimate.git\n',
      'https://github.com/cfisch3r/estimate',
    ],
    ['git@github.com:cfisch3r/estimate.git', 'https://github.com/cfisch3r/estimate'],
    [
      'ssh://git@github.com/cfisch3r/estimate.git',
      'https://github.com/cfisch3r/estimate',
    ],
    ['https://github.com/cfisch3r/estimate/', 'https://github.com/cfisch3r/estimate'],
  ])('reads %j', (remote, url) => {
    expect(githubUrl(remote)).toBe(url)
  })

  it.each([
    'https://gitlab.com/a/b.git',
    'git@github.com.evil.example:a/b.git',
    'https://github.com/a',
    '',
  ])('gives nothing for %j', (remote) => {
    expect(githubUrl(remote)).toBeUndefined()
  })
})

describe('parseAgentAnswer', () => {
  it('reads a fenced json block and bare json', () => {
    expect(parseAgentAnswer('```json\n{"risk":"high"}\n```')).toEqual({ risk: 'high' })
    expect(parseAgentAnswer('{"risk":"low"}')).toEqual({ risk: 'low' })
  })

  it.each(['not json', '[1]', 'null'])('rejects %s', (reply) => {
    expect(() => parseAgentAnswer(reply)).toThrow(/agent answer/)
  })
})

describe('originUrl', () => {
  const sandboxes: string[] = []
  afterEach(() => {
    for (const dir of sandboxes.splice(0)) rmSync(dir, { recursive: true, force: true })
  })

  function repo(origin?: string): string {
    const dir = mkdtempSync(join(tmpdir(), 'review-origin-'))
    sandboxes.push(dir)
    execFileSync('git', ['init', '-q'], { cwd: dir })
    if (origin) execFileSync('git', ['remote', 'add', 'origin', origin], { cwd: dir })
    return dir
  }

  it('gives nothing, and does not throw, in a repository without an origin remote', () => {
    expect(originUrl(repo())).toBeUndefined()
  })

  it('gives the GitHub address of the origin remote', () => {
    expect(originUrl(repo('git@github.com:someone/estimate.git'))).toBe(
      'https://github.com/someone/estimate',
    )
  })

  it('gives nothing for an origin that is not on GitHub', () => {
    expect(originUrl(repo('https://gitlab.com/someone/estimate.git'))).toBeUndefined()
  })
})

describe('changeset map', () => {
  const map: ChangesetMap = {
    layers: [
      {
        name: 'domain',
        root: {
          path: 'src/domain',
          label: 'domain',
          files: [],
          folders: [],
          changed: 0,
          startsCollapsed: false,
          collapsible: false,
        },
      },
    ],
    strips: [],
    offMap: 0,
    imports: { status: 'ok', edges: [], uses: [] },
  }

  it('places the map between Risk and Hot spots', () => {
    const html = page({ map: { status: 'ok', ...map } })
    const at = html.indexOf('id="changeset-map"')
    expect(at).toBeGreaterThan(html.indexOf('<h2>Risk</h2>'))
    expect(at).toBeLessThan(html.indexOf('<h2>Hot spots</h2>'))
  })

  it('notes an unavailable map under Not verified', () => {
    const html = page({
      map: {
        status: 'not available',
        reason: 'pr-review-guide.yaml has no map settings',
      },
    })
    const [shown] = html.split('<details>')
    expect(shown).toContain(
      '<li>Changeset map: pr-review-guide.yaml has no map settings</li>',
    )
    expect(html).not.toContain('changeset-map-data')
  })

  it('renders as before without a map', () => {
    expect(page()).not.toContain('changeset-map')
  })

  const withA: ChangesetMap = {
    ...map,
    layers: [
      {
        name: 'domain',
        root: {
          ...map.layers[0]!.root,
          files: [{ path: 'src/domain/a.ts', status: 'changed' }],
          changed: 1,
        },
      },
    ],
  }

  it('numbers the hot spots and links those on the map', () => {
    const html = page({
      map: { status: 'ok', ...withA },
      agent: { risk: 'high', hotSpots: [spot, { ...spot, file: 'docs/x.md', line: 3 }] },
    })
    expect(html).toContain(
      '<span class="spot-num"><span class="sr">Hot spot </span>1</span>',
    )
    expect(html).toContain(
      '<span class="spot-num"><span class="sr">Hot spot </span>2</span>',
    )
    expect(html.match(/class="show-on-map"/g)).toHaveLength(1)
    expect(html).toContain(
      '<button type="button" class="show-on-map" data-path="src/domain/a.ts">Show on map<span class="sr">: src/domain/a.ts</span></button>',
    )
  })

  it('embeds the marks with the map data', () => {
    const html = page({ map: { status: 'ok', ...withA } })
    expect(html).toContain('"marks":{"spots":{"src/domain/a.ts":[1]}')
  })

  it('escapes a responsibility in the data block', () => {
    const html = page({
      map: { status: 'ok', ...withA },
      agent: {
        risk: 'high',
        responsibilities: [{ file: 'src/domain/a.ts', text: '</script><b>x' }],
      },
    })
    expect(html).toContain('\\u003c/script>\\u003cb>x')
    expect(html).not.toContain('</script><b>')
  })

  it('builds marks only with a map', () => {
    expect(build().marks).toBeUndefined()
    expect(build({ map: { status: 'ok', ...map } }).marks).toEqual({
      spots: {},
      skim: {},
      responsibilities: {},
    })
  })
})
