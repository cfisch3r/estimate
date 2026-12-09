import { describe, expect, it } from 'vitest'
import { tabIdOf } from '../../domain/testFixtures'
import { parseStoredEntry } from './storedDiagnosticEntry'

const AT = '2026-11-20T10:00:00.000Z'
const TAB = tabIdOf('k3x9')
const parse = (fields: Record<string, unknown>) =>
  parseStoredEntry({ at: AT, ...fields }, TAB)

describe('parseStoredEntry', () => {
  it.each([
    { kind: 'session-start', sessionCode: 'QX7K2M', role: 'participant' },
    { kind: 'status', status: 'idle' },
    { kind: 'peer-join', peer: 'abcdef' },
    { kind: 'peer-leave', peer: 'abcdef' },
    { kind: 'join-error', error: 'handshake timed out' },
    { kind: 'join-error', error: 'incorrect password', peer: 'abcdef' },
    { kind: 'room-error', code: 'relay-failed' },
    { kind: 'room-error', code: 'peer-error', peer: 'abcdef' },
    {
      kind: 'rtc-candidates',
      attempt: 1,
      side: 'local',
      candidates: [{ type: 'host', protocol: 'udp' }],
    },
    {
      kind: 'rtc-state',
      attempt: 2,
      connectionState: 'connected',
      iceConnectionState: 'checking',
    },
    {
      kind: 'rtc-selected',
      attempt: 1,
      local: { type: 'host', protocol: 'udp' },
      remote: { type: 'srflx', protocol: 'udp' },
    },
  ])('reads back a $kind entry as written', (fields) => {
    expect(parse(fields)).toEqual({ ...fields, at: AT, tab: TAB })
  })

  it.each([
    ['not an object', null],
    ['a list', []],
  ])('refuses a value that is %s', (_, raw) => {
    expect(parseStoredEntry(raw, TAB)).toBeNull()
  })

  it.each([
    ['an unknown kind', { kind: 'teleport' }],
    [
      'a time in another format',
      { kind: 'status', status: 'idle', at: '2026-11-20 10:00' },
    ],
    ['no time', { kind: 'status', status: 'idle', at: undefined }],
    ['an unknown role', { kind: 'session-start', sessionCode: 'QX7K2M', role: 'host' }],
    ['no session code', { kind: 'session-start', role: 'participant' }],
    [
      'an empty session code',
      { kind: 'session-start', sessionCode: ' ', role: 'participant' },
    ],
    [
      'an attempt that is not a number',
      {
        kind: 'rtc-state',
        attempt: '1',
        connectionState: 'new',
        iceConnectionState: 'new',
      },
    ],
    ['a peer that is not text', { kind: 'peer-join', peer: 42 }],
    ['an unknown status', { kind: 'status', status: 'online' }],
    ['a blank peer', { kind: 'peer-join', peer: '  ' }],
    ['no peer', { kind: 'peer-leave' }],
    ['a blank optional peer', { kind: 'room-error', code: 'peer-error', peer: '' }],
    ['no error text', { kind: 'join-error' }],
    ['no error code', { kind: 'room-error' }],
    [
      'an attempt below 1',
      {
        kind: 'rtc-state',
        attempt: 0,
        connectionState: 'new',
        iceConnectionState: 'new',
      },
    ],
    ['no connection state', { kind: 'rtc-state', attempt: 1, iceConnectionState: 'new' }],
    [
      'an unknown side',
      { kind: 'rtc-candidates', attempt: 1, side: 'both', candidates: [] },
    ],
    [
      'an unknown candidate',
      {
        kind: 'rtc-candidates',
        attempt: 1,
        side: 'local',
        candidates: [{ type: 'host', protocol: 'sctp' }],
      },
    ],
    [
      'candidates that are not a list',
      { kind: 'rtc-candidates', attempt: 1, side: 'local' },
    ],
    [
      'a pair side that is not a candidate',
      {
        kind: 'rtc-selected',
        attempt: 1,
        local: 'host',
        remote: { type: 'host', protocol: 'udp' },
      },
    ],
  ])('refuses an entry with %s', (_, fields) => {
    expect(parse(fields)).toBeNull()
  })

  it('keeps a connection state the domain does not list, as unknown', () => {
    expect(
      parse({
        kind: 'rtc-state',
        attempt: 1,
        connectionState: 'reconnecting',
        iceConnectionState: 'reconnecting',
      }),
    ).toMatchObject({ connectionState: 'unknown', iceConnectionState: 'unknown' })
  })

  it('cuts a long peer id to the length the recorder writes', () => {
    expect(parse({ kind: 'peer-join', peer: 'abcdefghij' })).toMatchObject({
      peer: 'abcdef',
    })
  })

  it('takes the tab from where the entry was stored, not from the entry', () => {
    expect(parse({ kind: 'status', status: 'idle', tab: 'p7qa' })).toMatchObject({
      tab: 'k3x9',
    })
  })
})
