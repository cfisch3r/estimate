import { CopyIcon } from '@phosphor-icons/react/dist/csr/Copy'
import { Button, LiveRegion, Tag } from '../../../shared/ui'
import { DiagnosisLink } from '../../../features/open-diagnosis'
import type { SessionCode } from '../../../domain/sessionCode'
import type { LiveConnectionStatus } from '../../../domain/types'

interface LiveSessionStripProps {
  sessionCode: SessionCode
  connectionStatus: LiveConnectionStatus
  peerCount: number
  hasEverConnected: boolean
  onReconnect: () => void
}

export function LiveSessionStrip({
  sessionCode,
  connectionStatus,
  peerCount,
  hasEverConnected,
  onReconnect,
}: LiveSessionStripProps) {
  // Zero peers is NOT a connection loss for a facilitator: a participant closing
  // their tab at the end of a session is indistinguishable, at this layer, from a
  // link breaking. Only a join failure (`disconnected`, from a join-failure room error) is a
  // real fault. hasEverConnected (latched true once this room has had a peer,
  // never reset until a new session) is what lets "nobody has joined yet" read
  // differently from "everyone who was here has left".
  const statusTag =
    connectionStatus === 'connected'
      ? {
          variant: 'accent' as const,
          label: `${peerCount} participant${peerCount === 1 ? '' : 's'} connected`,
        }
      : connectionStatus === 'disconnected'
        ? { variant: 'outline' as const, label: 'Disconnected' }
        : hasEverConnected
          ? { variant: 'outline' as const, label: 'All participants disconnected' }
          : { variant: 'neutral' as const, label: 'Waiting for participants…' }

  return (
    <div className="workspace-strip">
      <span className="text-muted">Session code</span>
      <strong style={{ fontSize: '1.1rem', letterSpacing: '0.08em' }}>
        {sessionCode}
      </strong>
      <Button
        icon
        variant="ghost"
        aria-label="Copy session code"
        onClick={() => {
          navigator.clipboard?.writeText(sessionCode).catch(() => {})
        }}
      >
        <CopyIcon size={16} />
      </Button>
      <span style={{ flex: 1 }} />
      {/* The status comes first, so a screen reader hears the problem before
          the actions that fix it. */}
      <LiveRegion>
        <Tag variant={statusTag.variant}>{statusTag.label}</Tag>
      </LiveRegion>
      {connectionStatus === 'disconnected' && (
        <>
          <Button variant="ghost" onClick={onReconnect}>
            Reconnect
          </Button>
          <DiagnosisLink />
        </>
      )}
    </div>
  )
}
