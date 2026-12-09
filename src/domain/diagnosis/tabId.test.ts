import { describe, expect, it } from 'vitest'
import { createTabId } from './tabId'

describe('createTabId', () => {
  it('keeps the id exactly as given', () => {
    expect(createTabId('k3x9')).toEqual({ ok: true, value: 'k3x9' })
  })

  it('refuses a blank id', () => {
    expect(createTabId('  ')).toEqual({ ok: false, error: 'blank' })
  })
})
