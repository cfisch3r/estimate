import type { SessionName } from './sessionName'
import type { ItemId } from './itemId'
import type { AggregateResult, Estimate, EstimationUnit } from './estimate'
import type { DisplayName } from './displayName'
import type { ItemTitle } from './itemTitle'
import type { ParticipantId } from './participantId'

export interface Item {
  id: ItemId
  title: ItemTitle
  description: string
  notes: string
  finalResult: AggregateResult | null
  /** Live mode (facilitator side): participant submissions received for the
   *  current round on this item, keyed by participantId (last write wins).
   *  Always empty in Manual mode and after a Retry. */
  submissions: Estimate[]
  /** Live mode (facilitator side): whether this round's estimates have been
   *  revealed — Workspace state 1d. Reset to false by Retry. */
  revealed: boolean
  /** Live mode: this item's round number, bumped by Retry. Lets a participant
   *  that reconnects after missing both a Reveal and the following Retry tell
   *  the new round apart from the old one, which a `revealed` transition alone
   *  can't do (ADR-003, "Versioned rounds"). */
  round: number
}

/** What a participant client knows about the round the facilitator is running —
 *  populated from the facilitator's broadcast syncState / estimate / reveal
 *  messages. Facilitator clients don't use this; they hold the full `items` list. */
export type LiveRound = RoundReveal & {
  item: SnapshotItem
  /** The facilitator's round number for this item, mirrored from the snapshot. */
  round: number
  /** Who's in and who has submitted this round, with no estimate values
   *  (ADR-003, "Single owner"). Drives the "N of M submitted" line. */
  roster: RosterEntry[]
  /** This participant's own most recent submitted estimate (already validated),
   *  or null before submitting. Kept whole so a resend can send it as-is. */
  mySubmission: Estimate | null
  /** The item's agreed result, mirrored from the snapshot; null while pending. */
  finalResult: AggregateResult | null
}

/** A round's estimate values, which exist only once it is revealed (ADR-003,
 *  "Single owner"). Before that the empty array stays on the wire, so the
 *  snapshot's JSON shape is unchanged for older peers. `roundReveal()` narrows
 *  from a bare boolean. */
export type RoundReveal =
  { revealed: false; submissions: [] } | { revealed: true; submissions: Estimate[] }

/** A values-free roster row for the current round (ADR-003, "Single owner").
 *  One structure, two renderings: the facilitator's participant panel and the
 *  participant's "N of M submitted" line both read this instead of raw
 *  submission values, which never reach a participant before reveal. */
export interface RosterEntry {
  participantId: ParticipantId
  submitted: boolean
  connected: boolean
}

/** The subset of an item a participant needs to render the read-only detail —
 *  broadcast by the facilitator so participants never hold the full item list. */
export interface SnapshotItem {
  id: ItemId
  title: ItemTitle
  description: string
}

/** The facilitator's authoritative round state, as broadcast to (or pulled by)
 *  participants (ADR-003). Built by `buildSessionSnapshot`, applied by
 *  `applyFacilitatorSnapshot`; the wire adapter (`adapters/network/actions.ts`) only carries it. */
export type SessionSnapshot = RoundReveal & {
  currentItem: SnapshotItem | null
  /** The facilitator's session name, so a participant's kicker can show it next to
   *  the join code. Null when an older facilitator build sent none. */
  sessionName: SessionName | null
  /** The unit the facilitator is estimating in, so participant forms and bars
   *  label values with the session's unit rather than their local default. */
  unit: EstimationUnit
  /** The active item's round number, bumped by Retry. Lets a participant that
   *  reconnects after missing both a Reveal and a Retry tell the rounds apart
   *  from the snapshot alone (ADR-003, "Versioned rounds"). */
  round: number
  /** Who's in and who has submitted this round, with no estimate values.
   *  Drives a participant's "N of M submitted" line and the facilitator's
   *  panel alike. */
  roster: RosterEntry[]
  finalizedItemIds: ItemId[]
  /** The active item's agreed result, or null while it is pending (or nothing
   *  is active). It is the group's result, never one person's values, so it
   *  may reach participants before any reveal — an item finalized in an
   *  earlier session has no round to reveal. */
  finalResult: AggregateResult | null
}

export type SessionMode = 'manual' | 'live'

export const SESSION_ROLES = ['facilitator', 'participant'] as const

export type SessionRole = (typeof SESSION_ROLES)[number]

/** The states of this client's link to the session's peers. A link-level type, not an estimate one. */
export const CONNECTION_STATUSES = ['connecting', 'connected', 'disconnected'] as const

export type ConnectionStatus = (typeof CONNECTION_STATUSES)[number]

/** The link's ConnectionStatus, plus 'idle' for "not in a live session". */
export const LIVE_CONNECTION_STATUSES = [...CONNECTION_STATUSES, 'idle'] as const

export type LiveConnectionStatus = (typeof LIVE_CONNECTION_STATUSES)[number]

/** A client announcing which display name belongs to its `participantId`, so
 *  peers can label reveal rows with real names instead of "Teammate N". Kept off
 *  the pure `Estimate` wire type — names never enter the estimate core. */
export interface ParticipantAnnounce {
  participantId: ParticipantId
  name: DisplayName
}
