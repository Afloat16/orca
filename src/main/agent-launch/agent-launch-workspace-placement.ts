import {
  withoutReservedAgentCreateFields,
  type AgentLaunchModeReceipt
} from '../../shared/agent-launch/contracts/agent-launch-intent'
import type { AgentLaunchExecution } from './agent-launch-execution'
import { createLaunchPromptInputs } from './agent-launch-legacy-host'
import {
  terminalLaunchInputs,
  type AgentLaunchWorkspaceFactory
} from './agent-launch-surface-factories'

export async function resolveWorkspace(
  execution: AgentLaunchExecution,
  preflight: AgentLaunchModeReceipt,
  onWorkspaceCreated?: (worktreeId: string) => void
): Promise<Awaited<ReturnType<AgentLaunchWorkspaceFactory['createWorktree']>>> {
  const { intent } = execution
  if (intent.target.kind === 'existing') {
    const { worktree: worktreeId, connectionId, workspacePath } = intent.target
    return { worktreeId, connectionId, workspacePath, startupTerminalHandle: undefined }
  }
  const workspaces = execution.workspaces
  if (!workspaces) {
    throw new Error('agent_launch_workspace_factory_required')
  }
  execution.onStage?.('worktree_create')
  const createWorkspace =
    intent.target.kind === 'create-folder-workspace'
      ? workspaces.createFolderWorkspace?.bind(workspaces)
      : workspaces.createWorktree.bind(workspaces)
  if (!createWorkspace) {
    throw new Error('agent_launch_workspace_factory_required')
  }
  const deferredAgent = preflight.mode === 'structured' || Boolean(intent.startDir)
  const created = await createWorkspace({
    // Reserved fields must come from the launch intent, not a stale create payload.
    create: withoutReservedAgentCreateFields(intent.target.create),
    ...(onWorkspaceCreated ? { onWorkspaceCreated } : {}),
    ...(preflight.mode === 'structured' ? { promisedAgentChat: true } : {}),
    startupAgent: deferredAgent ? undefined : intent.agent,
    ...(deferredAgent ? {} : createLaunchPromptInputs(execution, preflight.mode)),
    ...(deferredAgent ? {} : terminalLaunchInputs(intent))
  })
  // Without a startup terminal, no command carried the prompt; delivery is still owed.
  const { promptRodeLaunchCommand, ...rest } = created
  return rest.startupTerminalHandle && promptRodeLaunchCommand
    ? { ...rest, promptRodeLaunchCommand: true }
    : rest
}
