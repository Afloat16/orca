import type { RemoteServerUpdateRestartConsent } from '../../../shared/remote-runtime/host-catalog/remote-server-update'
import { readUpdateRestartImpact } from '../../runtime/hosts/management/update-restart-impact'

/** Only the reported work may stop; later admissions, including same-id replacements, require another report. */
export function assertRemoteUpdateRestartConsent(consent: RemoteServerUpdateRestartConsent): void {
  const current = readUpdateRestartImpact()
  const chats = new Set(consent.chatSessionIds)
  const terminals = new Set(consent.terminalPtyIds)
  const ssh = new Set(consent.plainSshTargetIds)
  if (
    current.revision !== consent.revision ||
    current.chats.some((chat) => !chats.has(chat.sessionId)) ||
    current.terminalPtyIds.some((id) => !terminals.has(id)) ||
    current.plainSshTerminals?.some((terminal) => !ssh.has(terminal.targetId))
  ) {
    throw new Error('remote_update_restart_impact_changed')
  }
}
