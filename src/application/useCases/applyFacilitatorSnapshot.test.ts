import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createEstimate, estimateErrorText, type Estimate } from '../../domain/estimate'
import { useConnectionStore } from '../stores/connection'
import { useParticipantRoundStore } from '../stores/participantRound'
import { useSessionStore } from '../stores/session'
import { roundReveal } from '../../domain/round'
import { applyFacilitatorSnapshot } from './applyFacilitatorSnapshot'
import {
  participantIdOf,
  itemTitleOf,
  itemIdOf,
  sessionNameOf,
  roundNumberOf,
} from '../../domain/testFixtures'
import { FIRST_ROUND } from '../../domain/roundNumber'

function mine(best: number, likely: number, worst: number): Estimate {
  const result = createEstimate({
    participantId: participantIdOf('me-123'),
    best,
    likely,
    worst,
  })
  if (!result.ok) throw new Error(estimateErrorText(result.error))
  return result.value
}

function makeEstimate(overrides: Partial<Estimate> = {}): Estimate {
  const result = createEstimate({
    participantId: participantIdOf('p1'),
    best: 2,
    likely: 4,
    worst: 8,
    ...overrides,
  })
  if (!result.ok) throw new Error('test fixture invalid')
  return result.value
}

const snapshotItem = {
  id: itemIdOf('item-1'),
  title: itemTitleOf('Retry queue'),
  description: 'backoff',
}

beforeEach(() => {
  useSessionStore.setState({
    lifecycle: { status: 'new' },
    unit: 'days',
    items: [],
    activeItemId: null,
  })
  useConnectionStore.setState({
    mode: 'manual',
    role: 'facilitator',
    participantId: null,
  })
  useParticipantRoundStore.setState({ liveRound: null })
})

describe('applyFacilitatorSnapshot', () => {
  it('creates a live round from the facilitator snapshot and adopts its unit', () => {
    applyFacilitatorSnapshot({
      currentItem: snapshotItem,
      sessionName: sessionNameOf('Sprint'),
      unit: 'weeks',
      revealed: false,
      round: FIRST_ROUND,
      roster: [
        { participantId: participantIdOf('a'), submitted: false, connected: true },
        { participantId: participantIdOf('b'), submitted: true, connected: true },
      ],
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    })

    const round = useParticipantRoundStore.getState().liveRound
    expect(round).toMatchObject({
      item: snapshotItem,
      revealed: false,
      mySubmission: null,
      finalResult: null,
    })
    expect(useSessionStore.getState().unit).toBe('weeks')
  })

  it('clears the live round when the facilitator has no active item', () => {
    useParticipantRoundStore.setState({
      liveRound: {
        item: snapshotItem,
        submissions: [],
        revealed: true,
        round: FIRST_ROUND,
        roster: [],
        mySubmission: null,
        finalResult: null,
      },
    })

    applyFacilitatorSnapshot({
      currentItem: null,
      sessionName: sessionNameOf('Sprint'),
      unit: 'hours',
      revealed: false,
      round: FIRST_ROUND,
      roster: [],
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    })

    expect(useParticipantRoundStore.getState().liveRound).toBeNull()
    expect(useSessionStore.getState().unit).toBe('hours')
  })

  it('holds no estimate values pre-reveal, even across a same-item snapshot', () => {
    useParticipantRoundStore.setState({
      liveRound: {
        item: snapshotItem,
        submissions: [],
        revealed: false,
        round: FIRST_ROUND,
        roster: [],
        mySubmission: mine(2, 4, 8),
        finalResult: null,
      },
    })

    applyFacilitatorSnapshot({
      currentItem: snapshotItem,
      sessionName: sessionNameOf('Sprint'),
      unit: 'days',
      revealed: false,
      round: FIRST_ROUND,
      roster: [
        { participantId: participantIdOf('a'), submitted: false, connected: true },
        { participantId: participantIdOf('b'), submitted: true, connected: true },
      ],
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    })

    const round = useParticipantRoundStore.getState().liveRound
    expect(round?.mySubmission).toMatchObject({ best: 2, likely: 4, worst: 8 })
    expect(round?.submissions).toEqual([])
  })

  it('takes the frozen submission set from a revealed snapshot', () => {
    useParticipantRoundStore.setState({
      liveRound: {
        item: snapshotItem,
        submissions: [],
        revealed: false,
        round: FIRST_ROUND,
        roster: [],
        mySubmission: null,
        finalResult: null,
      },
    })

    applyFacilitatorSnapshot({
      currentItem: snapshotItem,
      sessionName: sessionNameOf('Sprint'),
      unit: 'days',
      revealed: true,
      round: FIRST_ROUND,
      roster: [
        { participantId: participantIdOf('a'), submitted: false, connected: true },
        { participantId: participantIdOf('b'), submitted: true, connected: true },
      ],
      submissions: [
        makeEstimate({
          participantId: participantIdOf('a'),
          best: 2,
          likely: 4,
          worst: 8,
        }),
        makeEstimate({
          participantId: participantIdOf('b'),
          best: 3,
          likely: 5,
          worst: 9,
        }),
      ],
      finalizedItemIds: [],
      finalResult: null,
    })

    const round = useParticipantRoundStore.getState().liveRound
    expect(round?.revealed).toBe(true)
    expect(round?.submissions.map((s) => s.participantId)).toEqual(['a', 'b'])
  })

  it('drops stale round-local state when a same-item snapshot bumps the round (Retry)', () => {
    useParticipantRoundStore.setState({
      liveRound: {
        item: snapshotItem,
        submissions: [makeEstimate()],
        revealed: true,
        round: FIRST_ROUND,
        roster: [],
        mySubmission: mine(2, 4, 8),
        finalResult: null,
      },
    })

    applyFacilitatorSnapshot({
      currentItem: snapshotItem,
      sessionName: sessionNameOf('Sprint'),
      unit: 'days',
      revealed: false,
      round: roundNumberOf(1),
      roster: [],
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    })

    const round = useParticipantRoundStore.getState().liveRound
    expect(round?.revealed).toBe(false)
    expect(round?.round).toBe(1)
    expect(round?.submissions).toEqual([])
    expect(round?.mySubmission).toBeNull()
  })

  it('drops stale round-local state on a round bump even without ever seeing the Reveal (missed both events)', () => {
    useParticipantRoundStore.setState({
      liveRound: {
        item: snapshotItem,
        submissions: [],
        revealed: false,
        round: FIRST_ROUND,
        roster: [],
        mySubmission: mine(2, 4, 8),
        finalResult: null,
      },
    })

    applyFacilitatorSnapshot({
      currentItem: snapshotItem,
      sessionName: sessionNameOf('Sprint'),
      unit: 'days',
      revealed: false,
      round: roundNumberOf(1),
      roster: [],
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    })

    const round = useParticipantRoundStore.getState().liveRound
    expect(round?.submissions).toEqual([])
    expect(round?.mySubmission).toBeNull()
  })

  it('adopts revealed:true from the snapshot for a peer with no prior round', () => {
    useParticipantRoundStore.setState({ liveRound: null })

    applyFacilitatorSnapshot({
      currentItem: snapshotItem,
      sessionName: sessionNameOf('Sprint'),
      unit: 'days',
      revealed: true,
      round: FIRST_ROUND,
      roster: [
        { participantId: participantIdOf('a'), submitted: false, connected: true },
        { participantId: participantIdOf('b'), submitted: true, connected: true },
      ],
      submissions: [makeEstimate({ participantId: participantIdOf('a') })],
      finalizedItemIds: [],
      finalResult: null,
    })

    expect(useParticipantRoundStore.getState().liveRound).toMatchObject({
      item: snapshotItem,
      revealed: true,
    })
  })

  it('resets round-local state when the active item changes', () => {
    useParticipantRoundStore.setState({
      liveRound: {
        item: snapshotItem,
        submissions: [makeEstimate()],
        revealed: true,
        round: FIRST_ROUND,
        roster: [],
        mySubmission: mine(2, 4, 8),
        finalResult: null,
      },
    })

    const nextItem = {
      id: itemIdOf('item-2'),
      title: itemTitleOf('Next'),
      description: '',
    }
    applyFacilitatorSnapshot({
      currentItem: nextItem,
      sessionName: sessionNameOf('Sprint'),
      unit: 'days',
      revealed: false,
      round: FIRST_ROUND,
      roster: [],
      submissions: [],
      finalizedItemIds: [],
      finalResult: null,
    })

    expect(useParticipantRoundStore.getState().liveRound).toMatchObject({
      item: nextItem,
      submissions: [],
      revealed: false,
      mySubmission: null,
      finalResult: null,
    })
  })
})

describe('applyFacilitatorSnapshot: session fields', () => {
  const base = {
    currentItem: snapshotItem,
    unit: 'weeks' as const,
    ...roundReveal(false, []),
    round: FIRST_ROUND,
    roster: [],
    finalizedItemIds: [],
    finalResult: null,
  }

  it("adopts the facilitator's session name", () => {
    applyFacilitatorSnapshot({ ...base, sessionName: sessionNameOf('Sprint 42') })

    expect(useSessionStore.getState().lifecycle).toEqual({
      status: 'joined',
      sessionName: 'Sprint 42',
    })
  })

  it("names the session after today when an older facilitator's snapshot has no name", () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 9, 12))
    applyFacilitatorSnapshot({ ...base, sessionName: null })
    vi.useRealTimers()

    expect(useSessionStore.getState().lifecycle).toEqual({
      status: 'joined',
      sessionName: 'Session 9 Dec 2026',
    })
  })
})
