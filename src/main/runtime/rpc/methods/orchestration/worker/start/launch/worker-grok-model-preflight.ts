import { grokLaunchCatalogForModel } from '../../../../../../../../shared/agent-session/options/catalog-providers/agent-session-option-catalog-grok'
import type { AgentSessionOptionCatalog } from '../../../../../../../../shared/agent-session/options/catalog-providers/agent-session-option-catalog-types'
import type { OrcaRuntimeService } from '../../../../../../orca-runtime'

/** No account-default catalog may stand in for an unresolved or non-native execution folder. */
export async function readWorkerGrokLaunchCatalog(
  runtime: OrcaRuntimeService,
  params: { agent?: string; model?: string; effort?: string },
  worktree: string | undefined
): Promise<AgentSessionOptionCatalog | undefined> {
  if (params.agent !== 'grok' || !params.model || !params.effort || !worktree) {
    return undefined
  }
  try {
    const workspacePath = await runtime.resolveStructuredAgentCatalogWorkspacePath(worktree)
    if (!workspacePath) {
      return undefined
    }
    const catalog = await runtime.structuredAgentModelCatalog()
    const listed = await catalog?.read({
      agent: 'grok',
      workspacePath,
      selectedModel: params.model,
      waitForListing: true,
      progress: false
    })
    if (!listed || listed.origin === 'unknown' || listed.unavailable) {
      return undefined
    }
    const model = listed.models.find((entry) => entry.id === params.model)
    return model && model.effortsKnown !== false ? grokLaunchCatalogForModel(model) : undefined
  } catch {
    return undefined
  }
}
