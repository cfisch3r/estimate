import type { CalendarDay } from '../../domain/calendarDay'
import type { SessionName } from '../../domain/sessionName'

/**
 * The download name for a saved session: the slugified session name plus the
 * save date, ending in `.estimate.json` — so saved files in one downloads
 * folder stay apart and sort by date per session. A name of only symbols, such
 * as emoji, leaves just the date.
 */
export function sessionFileName(sessionName: SessionName, savedOn: CalendarDay): string {
  // Drops only Latin accents: the marks of other scripts, such as Hindi vowel
  // signs, are part of the word.
  const slug = sessionName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
  const two = (n: number) => String(n).padStart(2, '0')
  const date = `${savedOn.year}-${two(savedOn.month)}-${two(savedOn.day)}`
  return `${slug ? `${slug}-` : ''}${date}.estimate.json`
}
