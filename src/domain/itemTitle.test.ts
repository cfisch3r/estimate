import { describe, expect, it } from 'vitest'
import { createItemTitle } from './itemTitle'

describe('createItemTitle', () => {
  it('trims the title', () => {
    expect(createItemTitle('  Retry queue  ')).toEqual({ ok: true, value: 'Retry queue' })
  })

  it.each(['', '   '])('refuses the blank title %j', (raw) => {
    expect(createItemTitle(raw)).toEqual({ ok: false, error: 'empty' })
  })
})
