import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// The Mermaid check: parses every Mermaid block in the changed Markdown files with the
// Mermaid major version GitHub renders with, and flags the GitHub gotchas of the Definition
// of Good's §6 that a parser alone doesn't name. Clipped labels, dark-mode colors and edges
// between adjacent lanes are not checked: only a look at the rendered page shows them.
//
// GitHub names no Mermaid version. In December 2026 its renderer bundle
// (viewscreen.githubusercontent.com) held diagram types only Mermaid 12 has (venn, wardley,
// cynefin, treeView), so the `mermaid` devDependency is pinned to 12; move the pin when
// GitHub moves to a new major version.
//
//   pnpm docs:mermaid              the Markdown files the branch changes against main,
//                                  plus uncommitted and untracked ones
//   pnpm docs:mermaid <file>...    only the given files
//
// Prints one line per problem, `file:line — [rule] message`, then a summary. Exits with 1
// when it found a problem.

export type Rule = 'parse-error' | 'sequence-semicolon' | 'malformed-br'

export interface MermaidBlock {
  file: string
  /** The 1-based line in the file of the block's first source line (after the fence). */
  line: number
  source: string
}

export interface Problem {
  file: string
  line: number
  rule: Rule
  message: string
}

/** Throws when Mermaid can't parse the source. */
export type Parse = (source: string) => Promise<unknown>

// Any indent, so a block in a nested list item counts; GitHub takes the info string's first
// word for the language.
const OPENING_FENCE = /^( *)(`{3,}|~{3,})\s*mermaid(?:\s.*)?$/

/** The fenced `mermaid` blocks of a Markdown text. An unclosed block runs to the end of the
 * text, as it does in GitHub's renderer. */
export function mermaidBlocks(markdown: string, file: string): MermaidBlock[] {
  const lines = markdown.split('\n')
  const blocks: MermaidBlock[] = []
  for (let i = 0; i < lines.length; i++) {
    const opening = OPENING_FENCE.exec(lines[i] ?? '')
    if (!opening) continue
    const indent = opening[1]?.length ?? 0
    const fence = opening[2] ?? '```'
    const closing = new RegExp(
      `^ *${fence[0] === '`' ? '`' : '~'}{${fence.length},}\\s*$`,
    )
    const start = i + 1
    let end = start
    while (end < lines.length && !closing.test(lines[end] ?? '')) end++
    blocks.push({
      file,
      line: start + 1,
      source: lines
        .slice(start, end)
        .map((line) => line.replace(new RegExp(`^ {0,${indent}}`), ''))
        .join('\n'),
    })
    i = end
  }
  return blocks
}

/** The diagram's type keyword: its first line that isn't empty, a comment or front matter. */
function diagramType(lines: string[]): string {
  let inFrontMatter = false
  for (const [index, raw] of lines.entries()) {
    const line = raw.trim()
    if (index === 0 && line === '---') {
      inFrontMatter = true
      continue
    }
    if (inFrontMatter) {
      if (line === '---') inFrontMatter = false
      continue
    }
    if (line === '' || line.startsWith('%%')) continue
    return line.split(/\s/)[0] ?? ''
  }
  return ''
}

// A message line has an arrow before its colon: ->, -->, ->>, -x, -), <<->> and so on.
const SEQUENCE_ARROW = /(<<)?-{1,2}(>>|>|x|\))/
// Mermaid's own escapes (#59;) and HTML entities (&amp;) end in a semicolon on purpose.
const ENTITY = /&#?\w+;|#\w+;/g
// Mermaid breaks a line only at <br>, <br/> or <br /> (any case).
const BR_LIKE_TAG = /<\s*[/\\]?\s*br\b[^<>]*>/gi
const LINE_BREAK = /^<br\s*\/?>$/i

/** The §6 gotchas of one block: a semicolon in a sequence-diagram message or note, which
 * ends the statement there, and a break tag Mermaid doesn't take for a line break. */
export function gotchas(block: MermaidBlock): Problem[] {
  const lines = block.source.split('\n')
  const sequence = diagramType(lines) === 'sequenceDiagram'
  const problems: Problem[] = []
  for (const [index, line] of lines.entries()) {
    const at = { file: block.file, line: block.line + index }
    const trimmed = line.trim()
    if (trimmed.startsWith('%%')) continue
    const colon = trimmed.indexOf(':')
    if (sequence && colon > 0) {
      const head = trimmed.slice(0, colon)
      const text = trimmed.slice(colon + 1)
      const isNote = /^note\s/i.test(head)
      if (
        (isNote || SEQUENCE_ARROW.test(head)) &&
        text.replace(ENTITY, '').includes(';')
      ) {
        problems.push({
          ...at,
          rule: 'sequence-semicolon',
          message: `a semicolon in a sequence-diagram ${isNote ? 'note' : 'message'} ends the statement there; use a comma`,
        })
      }
    }
    for (const [tag] of line.matchAll(BR_LIKE_TAG)) {
      if (!LINE_BREAK.test(tag)) {
        problems.push({
          ...at,
          rule: 'malformed-br',
          message: `"${tag}" is not a line break in Mermaid and shows as text; write <br/>`,
        })
      }
    }
  }
  return problems
}

// The front matter Mermaid removes before it parses, as its own regex finds it.
const FRONT_MATTER = /^-{3}\s*[\n\r](.*?)[\n\r]-{3}\s*[\n\r]+/s

/** The parse error as one line at its file line: Mermaid's first line without its
 * block-relative line number, plus the token it got if it says. An error at the end of the
 * block (Mermaid counts one line past it) is reported at the block's last line. */
function parseProblem(block: MermaidBlock, error: unknown): Problem {
  const text = error instanceof Error ? error.message : String(error)
  // Mermaid counts lines after the front matter it strips, so add the lines it removed.
  const frontMatter = FRONT_MATTER.exec(block.source)?.[0].split('\n').length ?? 1
  const lineInBlock = Number(/on line (\d+)/.exec(text)?.[1] ?? 1) + frontMatter - 1
  const lastLine = block.source.split('\n').length
  const got = /got '([^']+)'/.exec(text)?.[1]
  const first = (text.split('\n')[0] ?? '').replace(/ on line \d+/, '').trim()
  return {
    file: block.file,
    line: block.line + Math.min(lineInBlock, lastLine) - 1,
    rule: 'parse-error',
    message: got ? `${first} got '${got}'` : first,
  }
}

/** Every block of a Markdown text, parsed and checked for the §6 gotchas. */
export async function checkMarkdown(
  markdown: string,
  file: string,
  parse: Parse,
): Promise<{ blocks: number; problems: Problem[] }> {
  const blocks = mermaidBlocks(markdown, file)
  const problems: Problem[] = []
  for (const block of blocks) {
    try {
      await parse(block.source)
    } catch (error) {
      problems.push(parseProblem(block, error))
    }
    problems.push(...gotchas(block))
  }
  problems.sort((a, b) => a.line - b.line)
  return { blocks: blocks.length, problems }
}

/** Mermaid's own parser. Mermaid needs a DOM for its sanitizer, so a jsdom window stands in
 * for the browser's before Mermaid is first imported. */
export async function mermaidParser(): Promise<Parse> {
  if (!('window' in globalThis)) {
    // jsdom ships no types; this one constructor is all the check uses of it.
    // @ts-expect-error -- TS7016, no declaration file for 'jsdom'
    const { JSDOM } = (await import('jsdom')) as {
      JSDOM: new (html: string) => { window: { document: unknown } }
    }
    const { window } = new JSDOM('')
    Object.assign(globalThis, { window, document: window.document })
  }
  const { default: mermaid } = await import('mermaid')
  mermaid.initialize({ startOnLoad: false })
  return (source) => mermaid.parse(source)
}

function git(cwd: string, args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
}

function refExists(cwd: string, ref: string): boolean {
  try {
    execFileSync('git', ['rev-parse', '--verify', '--quiet', ref], {
      cwd,
      stdio: 'ignore',
    })
    return true
  } catch {
    return false
  }
}

/** The Markdown files the branch adds or changes against its merge base with `origin/main`
 * (or `main`), including uncommitted and untracked ones; deleted files are left out. */
export function changedMarkdownFiles(cwd: string): string[] {
  const base = ['origin/main', 'main'].find((ref) => refExists(cwd, ref))
  if (!base) throw new Error('Neither origin/main nor main exists; fetch main first.')
  const from = git(cwd, ['merge-base', base, 'HEAD']).trim()
  const changed = git(cwd, ['diff', '--name-only', '-z', '--diff-filter=d', from]).split(
    '\0',
  )
  const untracked = git(cwd, ['ls-files', '--others', '--exclude-standard', '-z']).split(
    '\0',
  )
  return [...new Set([...changed, ...untracked])]
    .filter((path) => path.endsWith('.md'))
    .sort()
}

async function main(paths: string[]): Promise<number> {
  const root = git(process.cwd(), ['rev-parse', '--show-toplevel']).trim()
  const files = paths.length > 0 ? paths : changedMarkdownFiles(root)
  const parse = await mermaidParser()
  let blocks = 0
  let checkedFiles = 0
  const problems: Problem[] = []
  for (const file of files) {
    const text = readFileSync(paths.length > 0 ? file : join(root, file), 'utf8')
    const result = await checkMarkdown(text, file, parse)
    blocks += result.blocks
    if (result.blocks > 0) checkedFiles++
    problems.push(...result.problems)
  }
  for (const p of problems) console.log(`${p.file}:${p.line} — [${p.rule}] ${p.message}`)
  console.log(
    blocks === 0
      ? `No Mermaid blocks in ${files.length} Markdown file(s).`
      : `${blocks} Mermaid block(s) in ${checkedFiles} file(s): ${problems.length} problem(s). Clipped labels, dark-mode colors and adjacent-lane edges are not checked; look at the rendered page on GitHub.`,
  )
  return problems.length > 0 ? 1 : 0
}

if (process.argv[1] === import.meta.filename) {
  main(process.argv.slice(2)).then(
    (code) => {
      process.exitCode = code
    },
    (error: unknown) => {
      console.error(error instanceof Error ? error.message : error)
      process.exitCode = 1
    },
  )
}
