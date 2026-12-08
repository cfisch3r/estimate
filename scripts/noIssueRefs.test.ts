// @vitest-environment node
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

// Each case runs the script against a throwaway tree holding one source file.
const script = join(import.meta.dirname, 'noIssueRefs.mjs')
let sandbox: string

afterEach(() => rmSync(sandbox, { recursive: true, force: true }))

function runWith(line: string, file = 'src/example.ts') {
  sandbox = mkdtempSync(join(tmpdir(), 'no-issue-refs-'))
  const path = join(sandbox, file)
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, `export const a = 1\n${line}\n`)
  return spawnSync(process.execPath, [script], { cwd: sandbox, encoding: 'utf-8' })
}

describe('comments:no-issue-refs', () => {
  it.each([
    '// fixed in #12',
    '  // see (#229) for the diagnosis',
    '/* #74 */',
    'const b = 2 // regression from #9',
    '// a pre-#8 peer',
    '{/* see #12 */}',
    'const x = 1 /* see #5 */',
  ])('refuses %s', (line) => {
    const run = runWith(line)
    expect(run.status).toBe(1)
    expect(run.stderr).toContain('example.ts:2')
  })

  it.each(['/**\n *  issue #7 sent bare estimates\n */', '/*\n   see #5\n*/'])(
    'refuses a reference inside a multi-line block comment: %s',
    (block) => {
      const run = runWith(block)
      expect(run.status).toBe(1)
      expect(run.stderr).toContain('example.ts:3')
    },
  )

  it.each([
    'specs/concept/e2e/steps.ts',
    'e2e/helpers.ts',
    'src/ui/View.tsx',
    'e2e/relay.mjs',
  ])('checks %s', (file) => {
    expect(runWith('// see #1', file).status).toBe(1)
  })

  it.each([
    "const colour = '#123'",
    "const url = 'https://example.com/#12'",
    '// a hex colour like #fff',
    '// the HTML entity &#123;',
    '// no reference here',
    "const glob = 'src/**/*.ts'\nconst c = '#1'",
    "/* a */ const c = '#1'",
  ])('accepts %s', (line) => {
    expect(runWith(line).status).toBe(0)
  })

  it('ignores files outside the checked folders and file types', () => {
    expect(runWith('// see #1', 'docs/notes.ts').status).toBe(0)
    expect(runWith('/* see #1 */', 'src/styles.css').status).toBe(0)
  })
})
