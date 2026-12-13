import { useAppStore } from '@/store'
import { acceptedAgentStatuses } from '@/store/slices/agent-status/status-ownership/accepted-agent-statuses'
import { defineFixture } from '../../../../component-fixtures/component-fixture'
import WorktreeCardAgents from './WorktreeCardAgents'
import { clearWorktreeAgentExpansionStateForTests, seedWorktreeAgentExpansionStateForTests } from './worktree-card-agents-expansion-state'
import type { Tab } from '../../../../../../shared/workspace-layout/tab-groups/tab-types'
import type { AgentStatusEntry, AgentStatusOrchestrationContext } from '../../../../../../shared/agent-status/contracts/agent-status-types'
import before from './orca-lineage-before.json'
import after from './orca-lineage-after.json'

type Proof = {
  worktreeId: string
  sessions: { sessionId: string; tabId: string }[]
  contexts: Record<string, AgentStatusOrchestrationContext>
  agents: { paneKey: string; state: AgentStatusEntry['state']; prompt: string; updatedAt: number; stateStartedAt: number }[]
}

function restored(proof: Proof) {
  return defineFixture({
    width: 480,
    setup: () => {
      const now = Date.now()
      const tabs: Tab[] = proof.sessions.map(({ sessionId, tabId }, index) => ({
        id: tabId, entityId: sessionId, contentType: 'agent-session', agentSessionAgent: 'codex',
        worktreeId: proof.worktreeId, groupId: 'fixture-group', executionHostId: 'local',
        label: 'Chat', customLabel: null, color: null, sortOrder: index, createdAt: now
      }))
      const entries: [string, AgentStatusEntry][] = proof.agents.map(row => [row.paneKey, {
        ...row, worktreeId: proof.worktreeId, agentType: 'codex', stateHistory: [], structuredHostOwned: true
      }])
      clearWorktreeAgentExpansionStateForTests()
      seedWorktreeAgentExpansionStateForTests(proof.worktreeId, {
        expandedLineageParents: new Set(Object.values(proof.contexts).flatMap(context => context.parentPaneKey ? [context.parentPaneKey] : [])),
        expandedIdleChildGroups: new Set(), compactRootListExpanded: true
      })
      useAppStore.setState({
        agentActivityDisplayMode: 'compact', unifiedTabsByWorktree: { [proof.worktreeId]: tabs },
        agentStatusByPaneKey: acceptedAgentStatuses(entries),
        runtimeAgentOrchestrationByPaneKey: proof.contexts
      })
    },
    render: () => <div className="flex flex-col gap-0.5 bg-sidebar p-4 text-sidebar-foreground">
      <div className="mb-3 text-sm font-medium">Restored native chats</div>
      <WorktreeCardAgents worktreeId={proof.worktreeId} />
    </div>
  })
}

export const beforeRestart = restored(before as Proof)
export const afterRestart = restored(after as Proof)
