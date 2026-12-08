// Fails when a comment in a `.ts`, `.tsx` or `.mjs` file under `src/`, `specs/`
// or `e2e/` carries an issue or PR number such as `#229`: `//` comments, block
// and JSX comments, wherever they start on a line and across lines. The tracker's
// numbers go stale and belong in commits and PRs (the clean-code plugin's
// `no-history-in-comments` rule). Strings aren't parsed, so a string holding
// `//` or `/*` after whitespace can be read as a comment.
//
//   pnpm comments:no-issue-refs
import { globSync, readFileSync } from 'node:fs'

const FILES = '{src,specs,e2e}/**/*.{ts,tsx,mjs}'

// A comment opens at the line start, after whitespace or after JSX's `{`, so the
// `//` in `https://…` and the `/*` in a glob like `src/**/*.ts` don't count.
const COMMENT_START = /(?:^|[\s{])(\/\/|\/\*)/
// `#` plus digits, not inside a word or an HTML entity (`&#123;`).
const ISSUE_REF = /(?:^|[\s(-])#\d+\b/

// The comment text on each line, carrying an open block comment over to the
// following lines.
function commentLines(lines) {
  let inBlock = false
  return lines.map((line) => {
    let comment = ''
    let rest = line
    while (rest.length > 0) {
      if (inBlock) {
        const end = rest.indexOf('*/')
        comment += ' ' + (end === -1 ? rest : rest.slice(0, end))
        if (end === -1) break
        inBlock = false
        rest = rest.slice(end + 2)
        continue
      }
      const start = COMMENT_START.exec(rest)
      if (!start) break
      const after = rest.slice(start.index + start[0].length)
      if (start[1] === '//') {
        comment += ' ' + after
        break
      }
      inBlock = true
      rest = after
    }
    return comment
  })
}

const refs = globSync(FILES, { exclude: (name) => name === 'node_modules' }).flatMap(
  (path) => {
    const lines = readFileSync(path, 'utf-8').split('\n')
    return commentLines(lines).flatMap((comment, index) =>
      ISSUE_REF.test(comment)
        ? [{ path, line: index + 1, text: lines[index].trim() }]
        : [],
    )
  },
)

if (refs.length > 0) {
  for (const { path, line, text } of refs) console.error(`${path}:${line}  ${text}`)
  console.error(
    `\n${refs.length} comment(s) with an issue number. Say what the code does now; the number belongs in the commit or PR.`,
  )
  process.exit(1)
}
console.log('No comment carries an issue number.')
