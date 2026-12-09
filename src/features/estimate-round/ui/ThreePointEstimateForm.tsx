import { useId, type ReactNode } from 'react'
import { GroupBox } from '../../../shared/ui/GroupBox'
import { GuardNote } from '../../../shared/ui/GuardNote'
import { LiveRegion } from '../../../shared/ui/LiveRegion'
import { PHASE_INFO, RANGE_INFO } from '../../../shared/copy'
import {
  UNIT_SUFFIX,
  type EstimateValues,
  type EstimationUnit,
} from '../../../domain/estimate'
import { RangeBar } from '../../../entities/estimate'
import { useThreePointDraft } from '../model/useThreePointDraft'
import { PhasePicker } from './PhasePicker'
import { ThreePointEstimateFields } from './ThreePointEstimateFields'
import { UncertaintyGuidanceNotes } from './UncertaintyGuidanceNotes'

type FormInfoKey = 'estimate' | 'phase' | 'range'

/** The shape of `useSingleInfoPopover`'s result. The caller owns it so it can
 *  share one open-popover slot with its own keys (e.g. a description popover
 *  outside the form). */
interface InfoPopover {
  openKey: string | null
  open: (key: FormInfoKey) => void
  close: () => void
}

interface ThreePointEstimateFormProps {
  unit: EstimationUnit
  initial: EstimateValues | null
  info: InfoPopover
  /** Focus the first input on mount. */
  focusOnMount?: boolean
  /** The actions below the form. Receives whether the draft is a valid estimate
   *  and its parsed values. */
  footer: (draft: { valid: boolean } & EstimateValues) => ReactNode
}

/** The Phase / Three-point / Range stack with the live bias guards, shared by the
 *  facilitator's Workspace and the participant's estimate view. Callers supply
 *  only what differs: the actions in `footer`. */
export function ThreePointEstimateForm({
  unit,
  initial,
  info,
  focusOnMount,
  footer,
}: ThreePointEstimateFormProps) {
  const draft = useThreePointDraft(initial, unit)
  const { entry } = draft
  const issueId = useId()
  const { openKey, open, close } = info

  return (
    <>
      <GroupBox
        label="Phase"
        info={PHASE_INFO}
        infoOpen={openKey === 'phase'}
        onInfoOpen={() => open('phase')}
        onInfoClose={close}
      >
        <PhasePicker level={draft.level} onChange={draft.setLevel} />
      </GroupBox>

      <ThreePointEstimateFields
        unit={unit}
        values={draft.values}
        onChange={draft.setField}
        issue={draft.issue}
        issueId={issueId}
        focusOnMount={focusOnMount}
        onFieldCommit={draft.flushIssue}
        infoOpen={openKey === 'estimate'}
        onInfoOpen={() => open('estimate')}
        onInfoClose={close}
      />

      <GroupBox
        label="Range"
        info={RANGE_INFO}
        infoOpen={openKey === 'range'}
        onInfoOpen={() => open('range')}
        onInfoClose={close}
      >
        {entry.valid ? (
          <>
            <RangeBar
              min={entry.values.best}
              max={entry.values.worst}
              expected={entry.values.likely}
              ci90={entry.ci90}
              unitSuffix={UNIT_SUFFIX[unit]}
              guidance={entry.guidance}
            />
            <UncertaintyGuidanceNotes
              guidance={entry.guidance}
              worst={entry.values.worst}
              unitSuffix={UNIT_SUFFIX[unit]}
            />
          </>
        ) : (
          <p className="text-muted" style={{ margin: 0, fontSize: 13 }}>
            Enter best, most likely and worst case above to see the range.
          </p>
        )}
      </GroupBox>

      <LiveRegion>
        {entry.valid && entry.symmetricGuard.fired && (
          <GuardNote variant="banner" headline="Symmetric range">
            Worst case in software usually has more room than best case. Double check.
          </GuardNote>
        )}
      </LiveRegion>
      <LiveRegion>
        {draft.issue && (
          <GuardNote variant="banner" headline={draft.issue.headline} id={issueId}>
            {draft.issue.message}
          </GuardNote>
        )}
      </LiveRegion>

      {footer({
        valid: entry.valid,
        best: draft.bestNum,
        likely: draft.likelyNum,
        worst: draft.worstNum,
      })}
    </>
  )
}
