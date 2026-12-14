import { isFloatingWorkspaceSelector } from '../../../../shared/workspace/identity/floating-workspace-worktree'
import { folderIdOfSelector } from '../../../../shared/workspace/identity/workspace-scope'
import { resolveAgentStartDirectory } from '../../../agent-launch/agent-launch-start-directory'
import {
  isLocalBotHomeDirectory,
  lookupFolderWorkspace
} from '../../../workspaces/cleanup/chat-history/deleted-bot-home-paths'
import type { OrcaRuntimeService } from '../../orca-runtime'

/** Pin explicit folders and workspace kinds whose identity alone cannot preserve their directory. */
export async function resolveStructuredSessionCreateDirectory(
  runtime: Pick<OrcaRuntimeService, 'resolveRuntimeFileTarget' | 'requireStore'>,
  worktree: string,
  startDir?: string
): Promise<string | undefined> {
  if (startDir) {
    return resolveAgentStartDirectory(runtime, worktree, startDir)
  }
  if (isFloatingWorkspaceSelector(worktree)) {
    return (await runtime.resolveRuntimeFileTarget(worktree)).worktree.path
  }
  const botFolderId = folderIdOfSelector(worktree)
  const botFolder = botFolderId
    ? lookupFolderWorkspace(runtime.requireStore(), botFolderId)
    : undefined
  const botHomeFolder = botFolder && !botFolder.connectionId ? botFolder.folderPath : undefined
  return isLocalBotHomeDirectory(botHomeFolder) ? botHomeFolder : undefined
}
