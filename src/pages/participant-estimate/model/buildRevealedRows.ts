import type { ParticipantId } from '../../../domain/participantId'
import type { Estimate } from '../../../domain/estimate'
import { participantLabels } from '../../../domain/participantLabel'

export interface RevealedRow {
  participantId: ParticipantId
  label: string
  estimate: Estimate
}

/** The revealed list's rows: "You" for this client, otherwise the announced
 *  name, falling back to a "Teammate N" label. Labelling is the shared
 *  `participantLabels` rule (every non-self row consumes a number), so a given
 *  peer's "Teammate N" stays put when a *different* peer's announce arrives and
 *  matches the facilitator's view. */
export function buildRevealedRows(
  submissions: Estimate[],
  participantId: ParticipantId | null,
  participantNames: Record<string, string>,
): RevealedRow[] {
  const labels = participantLabels(
    submissions.map((e) => e.participantId),
    participantNames,
    participantId === null ? undefined : { id: participantId, label: 'You' },
  )
  return submissions.map((estimate, index) => ({
    participantId: estimate.participantId,
    label: labels[index]!,
    estimate,
  }))
}
