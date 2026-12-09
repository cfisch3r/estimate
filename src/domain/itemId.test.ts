import { describe, expect, it } from 'vitest'
import { createItemId } from './itemId'

describe('createItemId', () => {
  it('keeps the id exactly as given', () => {
    expect(createItemId(' item-1 ')).toEqual({ ok: true, value: ' item-1 ' })
  })

  it.each(['', '   '])('refuses the blank id %j', (raw) => {
    expect(createItemId(raw)).toEqual({ ok: false, error: 'blank' })
  })
})
