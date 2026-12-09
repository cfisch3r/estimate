/** `raw` trimmed and cut to `max` code points, so an emoji is never split in
 *  half; empty when nothing but whitespace was given. */
export function trimmedName(raw: string, max: number): string {
  return Array.from(raw.trim()).slice(0, max).join('')
}
