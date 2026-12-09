import { useNavigate } from 'react-router'
import { PencilSimpleIcon } from '@phosphor-icons/react/dist/csr/PencilSimple'
import { NotebookIcon } from '@phosphor-icons/react/dist/csr/Notebook'
import { useId } from 'react'
import { Button, Input, Select, VisuallyHidden } from '../../../shared/ui'
import { ROUTES } from '../../../shared/lib/routes'
import { useSessionStore } from '../../../application'
import type { EstimationUnit } from '../../../domain/estimate'
import type { SessionName } from '../../../domain/sessionName'
import { sessionNameIn } from '../../../domain/sessionLifecycle'
import { useSessionNameField } from '../model/useSessionNameField'

/** The merged card's top bar: editable session name, estimation unit, and the
 *  Summary shortcut. */
export function WorkspaceTopBar() {
  const sessionName = useSessionStore((s) => sessionNameIn(s.lifecycle))
  const unit = useSessionStore((s) => s.unit)
  const setUnit = useSessionStore((s) => s.setUnit)
  const navigate = useNavigate()

  return (
    <div className="workspace-topbar">
      {sessionName !== null && <SessionNameField name={sessionName} />}
      <PencilSimpleIcon
        size={12}
        style={{ color: 'var(--color-neutral-500)', flex: 'none' }}
      />
      <span className="text-muted" style={{ fontSize: 12, flex: 'none' }}>
        ·
      </span>
      <Select
        aria-label="Estimation unit"
        value={unit}
        onChange={(e) => setUnit(e.target.value as EstimationUnit)}
        style={{
          height: 22,
          fontSize: 12,
          padding: '0 4px',
          width: 'auto',
          flex: 'none',
        }}
      >
        <option value="hours">Hours</option>
        <option value="days">Days</option>
        <option value="weeks">Weeks</option>
      </Select>
      <span style={{ flex: 1 }} />
      <Button variant="ghost" onClick={() => navigate(ROUTES.summary)}>
        <NotebookIcon size={15} />
        Summary
      </Button>
    </div>
  )
}

function SessionNameField({ name }: { name: SessionName }) {
  const field = useSessionNameField(name)
  const hintId = useId()
  return (
    <>
      <span id={hintId} hidden>
        Enter saves the name, Escape undoes the change.
      </span>
      <VisuallyHidden>
        <output>{field.refusal}</output>
      </VisuallyHidden>
      <Input
        aria-label="Session name"
        aria-describedby={hintId}
        value={field.text}
        onChange={(e) => field.change(e.target.value)}
        onBlur={field.commit}
        onKeyDown={field.onKeyDown}
        style={{
          fontFamily: 'var(--font-heading)',
          fontSize: 15,
          fontWeight: 500,
          border: 'none',
          background: 'transparent',
          padding: 0,
          height: 'auto',
          flex: 'none',
          width: 'auto',
          minWidth: 120,
        }}
      />
    </>
  )
}
