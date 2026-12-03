// @vitest-environment node
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  changedMarkdownFiles,
  checkMarkdown,
  gotchas,
  mermaidBlocks,
  mermaidParser,
  type MermaidBlock,
  type Parse,
} from './mermaidCheck.ts'

// The Mermaid check stands in for a look at GitHub's rendered page for everything a parser
// can see: a block that doesn't parse, and the §6 gotchas that parse but render wrongly.
// Each case plants one block and checks the line and rule reported, so a fence or a rule
// that stops matching fails here instead of letting a broken diagram through.

const fence = (source: string, info = 'mermaid', marker = '```') =>
  `${marker}${info}\n${source}\n${marker}`

const block = (source: string): MermaidBlock => ({ file: 'doc.md', line: 10, source })

describe('mermaidBlocks', () => {
  it('finds each mermaid block with the file line of its first source line', () => {
    const markdown = [
      '# Title',
      '',
      fence('flowchart LR\n  A --> B'),
      '',
      fence('const a = 1', 'ts'),
      fence('sequenceDiagram\n  A->>B: hi', 'mermaid', '~~~~'),
    ].join('\n')

    expect(mermaidBlocks(markdown, 'doc.md')).toEqual([
      { file: 'doc.md', line: 4, source: 'flowchart LR\n  A --> B' },
      { file: 'doc.md', line: 12, source: 'sequenceDiagram\n  A->>B: hi' },
    ])
  })

  it('keeps a shorter fence inside a longer one as content', () => {
    const markdown = '````mermaid\nflowchart LR\n```\nA --> B\n````'

    expect(mermaidBlocks(markdown, 'doc.md')[0]?.source).toBe(
      'flowchart LR\n```\nA --> B',
    )
  })

  it("strips the opening fence's indent from a block inside a list item", () => {
    const markdown = '- item\n\n  ```mermaid\n  flowchart LR\n    A --> B\n  ```'

    expect(mermaidBlocks(markdown, 'doc.md')).toEqual([
      { file: 'doc.md', line: 4, source: 'flowchart LR\n  A --> B' },
    ])
  })

  it('finds a block in a nested list item and one with more info-string words', () => {
    const markdown =
      '- a\n  - b\n\n    ```mermaid\n    flowchart LR\n    ```\n```mermaid title="x"\npie\n```'

    expect(mermaidBlocks(markdown, 'doc.md')).toEqual([
      { file: 'doc.md', line: 5, source: 'flowchart LR' },
      { file: 'doc.md', line: 8, source: 'pie' },
    ])
  })

  it('runs an unclosed block to the end of the text', () => {
    expect(mermaidBlocks('```mermaid\nflowchart LR\nA --> B', 'doc.md')).toEqual([
      { file: 'doc.md', line: 2, source: 'flowchart LR\nA --> B' },
    ])
  })
})

describe('gotchas', () => {
  it('flags a semicolon in a sequence-diagram message', () => {
    const problems = gotchas(block('sequenceDiagram\n  A->>B: open; then send'))

    expect(problems).toEqual([
      expect.objectContaining({ file: 'doc.md', line: 11, rule: 'sequence-semicolon' }),
    ])
    expect(problems[0]?.message).toContain('message')
  })

  it('flags a semicolon in a sequence-diagram note', () => {
    const problems = gotchas(block('sequenceDiagram\n  Note over A,B: local; then sent'))

    expect(problems).toEqual([
      expect.objectContaining({ line: 11, rule: 'sequence-semicolon' }),
    ])
    expect(problems[0]?.message).toContain('note')
  })

  it.each([
    [
      'every arrow form',
      'sequenceDiagram\n  A-->>B: a; b\n  A-xB: a; b\n  A--)B: a; b\n  A<<->>B: a; b',
      4,
    ],
    [
      'after a front matter and a comment',
      '---\ntitle: T\n---\n%% c\nsequenceDiagram\n  A->>B: a; b',
      1,
    ],
  ])('finds the semicolon with %s', (_name, source, count) => {
    expect(gotchas(block(source))).toHaveLength(count)
  })

  it.each([
    ['a comma', 'sequenceDiagram\n  A->>B: open, then send'],
    ["Mermaid's own escape and an entity", 'sequenceDiagram\n  A->>B: a #59; b &amp; c'],
    ['a comment line', 'sequenceDiagram\n  %% A->>B: a; b\n  A->>B: ok'],
    ['a line that is no message', 'sequenceDiagram\n  participant A as a: b; c'],
    ['a flowchart', 'flowchart LR\n  A -->|a: b; c| B'],
  ])('leaves %s alone', (_name, source) => {
    expect(gotchas(block(source))).toEqual([])
  })

  it.each(['</br>', '<br\\>', '< br>', '<br/ >'])(
    'flags %s, which Mermaid does not break at',
    (tag) => {
      const problems = gotchas(block(`flowchart LR\n  A["one${tag}two"] --> B`))

      expect(problems).toEqual([
        expect.objectContaining({ line: 11, rule: 'malformed-br' }),
      ])
      expect(problems[0]?.message).toContain(tag)
    },
  )

  it.each(['<br/>', '<br>', '<br />', '<BR/>'])('takes %s for a line break', (tag) => {
    expect(gotchas(block(`flowchart LR\n  A["one${tag}two"] -->|x${tag}y| B`))).toEqual(
      [],
    )
  })

  it.each([
    ['a tag that only contains br', 'flowchart LR\n  A["<abbr>x</abbr>"] --> B'],
    ['an edge labelled br', 'flowchart LR\n  A <-- br --> B'],
  ])('does not take %s for a break tag', (_name, source) => {
    expect(gotchas(block(source))).toEqual([])
  })
})

describe('checkMarkdown with Mermaid', () => {
  let parse: Parse
  beforeAll(async () => {
    parse = await mermaidParser()
  })

  it('reports nothing for diagrams that parse', async () => {
    const markdown = [
      fence('flowchart LR\n  A["a<br/>b"] --> B'),
      fence('sequenceDiagram\n  A->>B: hi\n  Note over A,B: done'),
    ].join('\n')

    expect(await checkMarkdown(markdown, 'doc.md', parse)).toEqual({
      blocks: 2,
      problems: [],
    })
  })

  it("reports a parse error at the file line Mermaid's message names", async () => {
    const markdown = `# T\n\n${fence('flowchart LR\n  A --> B\n  B -->')}`

    const { problems } = await checkMarkdown(markdown, 'doc.md', parse)

    expect(problems).toEqual([
      expect.objectContaining({ file: 'doc.md', line: 6, rule: 'parse-error' }),
    ])
    expect(problems[0]?.message).toMatch(/^Parse error: got 'EOF'$/)
  })

  it('counts the front matter Mermaid strips before it parses', async () => {
    const source = '---\ntitle: T\n---\nflowchart LR\n  A --> B\n  B --> C[\n  C --> D'

    const { problems } = await checkMarkdown(fence(source), 'doc.md', parse)

    expect(problems).toEqual([expect.objectContaining({ line: 8, rule: 'parse-error' })])
  })

  it('reports a diagram type Mermaid does not know at the first line', async () => {
    const { problems } = await checkMarkdown(fence('notADiagram\n  A'), 'doc.md', parse)

    expect(problems).toEqual([expect.objectContaining({ line: 2, rule: 'parse-error' })])
  })

  it('reports the parse error and the gotcha that caused it, in line order', async () => {
    const markdown = fence('sequenceDiagram\n  A->>B: ok\n  A->>B: open; then send')

    const { problems } = await checkMarkdown(markdown, 'doc.md', parse)

    expect(problems.map((p) => p.rule).sort()).toEqual([
      'parse-error',
      'sequence-semicolon',
    ])
    expect(problems.every((p) => p.line === 4)).toBe(true)
  })
})

describe('changedMarkdownFiles and the command', () => {
  const repo = mkdtempSync(join(tmpdir(), 'mermaid-check-'))
  const script = join(import.meta.dirname, 'mermaidCheck.ts')
  const run = (...args: string[]) =>
    execFileSync('git', args, { cwd: repo, encoding: 'utf8' })
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(repo, path)), { recursive: true })
    writeFileSync(join(repo, path), text)
  }

  beforeAll(() => {
    run('init', '-q', '-b', 'main')
    run('config', 'user.email', 'test@example.com')
    run('config', 'user.name', 'Test')
    write('docs/kept.md', fence('flowchart LR\n  A --> B'))
    write('docs/removed.md', 'gone')
    run('add', '.')
    run('commit', '-q', '-m', 'base')
    run('checkout', '-q', '-b', 'topic')
    write('docs/committed.md', fence('flowchart LR\n  A --> B'))
    write('docs/script.ts', 'x')
    run('add', '.')
    run('commit', '-q', '-m', 'topic')
    rmSync(join(repo, 'docs/removed.md'))
    write('docs/untracked.md', fence('sequenceDiagram\n  A->>B: a; b'))
  })

  afterAll(() => rmSync(repo, { recursive: true, force: true }))

  it("lists the branch's added, changed and untracked Markdown files, not deleted ones", () => {
    expect(changedMarkdownFiles(repo)).toEqual(['docs/committed.md', 'docs/untracked.md'])
  })

  it('checks the changed files and fails on a problem', () => {
    const result = spawnSync('node', [script], { cwd: repo, encoding: 'utf8' })

    expect(result.status).toBe(1)
    expect(result.stdout).toContain('docs/untracked.md:3 — [sequence-semicolon]')
    expect(result.stdout).toContain('2 Mermaid block(s) in 2 file(s)')
  })

  it('checks only the given files and passes when they are clean', () => {
    const result = spawnSync('node', [script, 'docs/kept.md'], {
      cwd: repo,
      encoding: 'utf8',
    })

    expect(result.status).toBe(0)
    expect(result.stdout).toContain('1 Mermaid block(s) in 1 file(s): 0 problem(s)')
  })
})
