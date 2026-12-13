import type { AgentLaunchPreferences } from '../../../../../../../../shared/agent-session/lifecycle/operations/agent-session-host-authority'
import type { AgentSessionOptionCatalog } from '../../../../../../../../shared/agent-session/options/catalog-providers/agent-session-option-catalog-types'
import type { TuiAgent } from '../../../../../../../../shared/agent-launch/catalog/tui-agent'

export type OrchestrationWorkerLaunchSelection = {
  agent: TuiAgent | null
  model: string | null
  effort: string | null
}

export type OrchestrationWorkerLaunchReceipt = {
  requested: OrchestrationWorkerLaunchSelection
  effective: OrchestrationWorkerLaunchSelection | null
}

export type WorkerLaunchPreferences = {
  preferences: AgentLaunchPreferences | undefined
  receipt: OrchestrationWorkerLaunchReceipt
  /** Main-internal context; only the receipt is recorded or returned to a caller. */
  launchCatalog?: AgentSessionOptionCatalog
  warning?: string
}
