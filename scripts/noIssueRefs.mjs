// Fails when a code comment carries an issue or PR number such as `#229`.
// Comments state the present code; the tracker's numbers go stale and belong in
// commit messages and PRs (the clean-code plugin's `no-history-in-comments` rule).
//
//   pnpm comments:no-issue-refs
import { globSync, readFileSync } from 'node:fs'

const FILES = '{src,specs,e2e}/**/*.{ts,tsx,mjs}'

// A `//` comment starts at the line start or after whitespace, so the `//` in a
// URL string (`https://…`) isn't mistaken for one.
const LINE_COMMENT = /(?:^|\s)\/\/(.*)$/
// A line inside or opening a block comment.
const BLOCK_COMMENT = /^\s*(?:\/\*+|\*)(.*)$/
// `#` plus digits, not inside a word or an HTML entity (`&#123;`).
const ISSUE_REF = /(?:^|[\s(-])#\d+\b/

function commentText(line) {
  return BLOCK_COMMENT.exec(line)?.[1] ?? LINE_COMMENT.exec(line)?.[1] ?? null
}

const refs = globSync(FILES, { exclude: (name) => name === 'node_modules' }).flatMap(
  (path) =>
    readFileSync(path, 'utf-8')
      .split('\n')
      .map((text, index) => ({ path, line: index + 1, text: text.trim() }))
      .filter(({ text }) => {
        const comment = commentText(text)
        return comment !== null && ISSUE_REF.test(comment)
      }),
)

if (refs.length > 0) {
  for (const { path, line, text } of refs) console.error(`${path}:${line}  ${text}`)
  console.error(
    `\n${refs.length} comment(s) with an issue number. Say what the code does now; the number belongs in the commit or PR.`,
  )
  process.exit(1)
}
console.log('No comment carries an issue number.')
