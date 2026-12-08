import { describe, expect, it } from 'vitest'
import { generateSessionCode } from './sessionCode'

describe('generateSessionCode', () => {
  it('is practically unique across many calls', () => {
    const codes = new Set(Array.from({ length: 1000 }, generateSessionCode))
    expect(codes.size).toBeGreaterThan(990)
  })
})
