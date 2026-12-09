import { describe, expect, it } from 'vitest'
import { iceConnectionStateOf, peerConnectionStateOf } from './connectionStates'

describe('peerConnectionStateOf', () => {
  it('keeps a state the browser names', () => {
    expect(peerConnectionStateOf('connecting')).toBe('connecting')
  })

  it('records a state it doesn’t know as unknown', () => {
    expect(peerConnectionStateOf('checking')).toBe('unknown')
  })
})

describe('iceConnectionStateOf', () => {
  it('keeps a state the browser names', () => {
    expect(iceConnectionStateOf('completed')).toBe('completed')
  })

  it('records a state it doesn’t know as unknown', () => {
    expect(iceConnectionStateOf('connecting')).toBe('unknown')
  })
})
