import { describe, expect, it } from 'vitest'
import { createDisplayName, MAX_DISPLAY_NAME_LENGTH } from './displayName'

describe('createDisplayName', () => {
  it('trims the name', () => {
    expect(createDisplayName('  Sam Rivera  ')).toEqual({ ok: true, value: 'Sam Rivera' })
  })

  it('refuses a name that is empty after trimming', () => {
    expect(createDisplayName('   ')).toEqual({ ok: false, error: 'empty' })
  })

  it('cuts a name longer than the maximum, after trimming', () => {
    const long = ` ${'a'.repeat(MAX_DISPLAY_NAME_LENGTH + 5)}`
    expect(createDisplayName(long)).toEqual({
      ok: true,
      value: 'a'.repeat(MAX_DISPLAY_NAME_LENGTH),
    })
  })

  it('cuts whole characters, never half an emoji', () => {
    const atLimit = `${'a'.repeat(MAX_DISPLAY_NAME_LENGTH - 1)}🦊`
    expect(createDisplayName(`${atLimit}🦊`)).toEqual({ ok: true, value: atLimit })
  })
})
