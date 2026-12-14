import type { Automation } from '../automation-definition'
import { requireWorkspaceStartDir } from '../../agent-launch/contracts/workspace-start-dir'

export function automationStartDir(
  automation: Pick<Automation, 'startDir' | 'bot'>
): string | null {
  const path = automation.startDir == null ? null : requireWorkspaceStartDir(automation.startDir)
  if (path && path !== '.' && automation.bot) {
    throw new Error("A bot automation runs in the bot's own folder.")
  }
  return path === '.' ? null : path
}
