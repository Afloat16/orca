import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { getDefaultWorkspaceSession } from '../../../../../../../shared/orca-profiles/constants'
import { tokenizeStartupCommand } from '../../../../../../../shared/agent-launch/startup/tui-agent-startup-shell'
import { agentLaunchQuotingShell } from '../../../../../../../shared/agent-launch/startup/agent-launch-runtime'
import type { AgentStartupSettings } from '../../../../../../../shared/agent-launch/startup/agent-startup-plan-inputs'
import type { AgentSessionModelOption } from '../../../../../../../shared/agent-session/options/model-catalog/agent-session-model-option'
import { HEADLESS_RUNTIME_WINDOW_ID } from '../../../../../../../shared/remote-runtime/session-graph/runtime-session-contracts'
import {
  ORCHESTRATION_CONTRACT_RUNTIME_CAPABILITY,
  ORCHESTRATION_FEDERATION_RUNTIME_CAPABILITY,
  ORCHESTRATION_WORKER_LAUNCH_PREFERENCES_RUNTIME_CAPABILITY
} from '../../../../../../../shared/orchestration/orchestration-runtime-capabilities'
import { createAgentModelCatalogService } from '../../../../../../native-chat/agent-model-catalog/agent-model-catalog-service'
import {
  AgentModelCatalogStore,
  type AgentModelCatalogProbe
} from '../../../../../../native-chat/agent-model-catalog/agent-model-catalog-store'
import {
  partialRuntimeStore,
  storeFolderWorkspace
} from '../../../../../construction/test-context/runtime-store-partial-fixture'
import {
  withDurableRuntimeStore,
  withRuntimePaneAdmission
} from '../../../../../construction/test-context/runtime-durable-store-fixture'
import { createOrchestrationRpcHarness } from '../../rpc-test-harness'
import { registerBoundPty } from '../../../../../terminal/layout/bind-first-pane.test-fixture'

const harness = createOrchestrationRpcHarness()
let root: string | undefined
let service: ReturnType<typeof createAgentModelCatalogService> | undefined

afterEach(async () => {
  await service?.stop()
  service = undefined
  harness.cleanup()
  vi.restoreAllMocks()
  if (root) {
    await rm(root, { recursive: true, force: true })
    root = undefined
  }
})

async function setupWorker(models: AgentSessionModelOption[]) {
  root = await mkdtemp(join(tmpdir(), 'orca-grok-worker-'))
  const settings: AgentStartupSettings = { agentPermissionDefault: 'own' }
  let session = getDefaultWorkspaceSession()
  const folder = storeFolderWorkspace({
    id: 'grok-worker',
    projectGroupId: 'group',
    folderPath: root,
    executionHostId: 'local'
  })
  const store = withDurableRuntimeStore(
    withRuntimePaneAdmission(
      partialRuntimeStore({
        getFolderWorkspaces: () => [folder],
        getWorkspaceSession: () => session,
        setWorkspaceSession: (next) => {
          session = next
        },
        getSettings: () => settings
      })
    )
  )
  const { runtime, db, ctx } = harness.setup(false, store)
  vi.mocked(runtime.getTerminalPaneKey).mockRestore()
  vi.mocked(runtime.getLiveTerminalPaneKey).mockRestore()
  vi.mocked(runtime.getTerminalProcessIncarnation).mockRestore()
  await runtime.syncWindowGraph(HEADLESS_RUNTIME_WINDOW_ID, { tabs: [], leaves: [] })
  const coordinatorPane = {
    tabId: 'tab-coordinator',
    leafId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    incarnationId: 'coordinator-process'
  }
  registerBoundPty(runtime, 'pty-coordinator', 'folder:grok-worker', null, coordinatorPane)
  const coordinator = runtime.getTerminalHandleForPaneKey(
    `${coordinatorPane.tabId}:${coordinatorPane.leafId}`
  )
  if (!coordinator) {
    throw new Error('coordinator terminal was not registered')
  }
  const run = db.createRun({
    objective: 'Test discovered effort',
    coordinatorHandle: coordinator,
    coordinatorPaneKey: `${coordinatorPane.tabId}:${coordinatorPane.leafId}`
  })
  const probe: AgentModelCatalogProbe = async () => ({
    origin: 'probe',
    complete: true,
    models: []
  })
  probe.resolve = async (_home, cwd, _lookup, _operation, launchDirectory) => ({
    identity: { command: 'grok', cwd, launchDirectory },
    run: async () => ({
      origin: 'probe',
      complete: true,
      // Only the launcher resolved for the worker's execution folder knows this menu.
      models: (launchDirectory ?? cwd) === root ? models : []
    })
  })
  service = createAgentModelCatalogService({
    store: new AgentModelCatalogStore({ now: () => 1000 }),
    getConversation: () => undefined,
    getRecord: () => undefined,
    drivesRecord: () => true,
    resolveAccountHome: async () => ({ variable: 'GROK_HOME', path: root! }),
    probes: { grok: probe }
  })
  vi.spyOn(runtime, 'structuredAgentModelCatalog').mockResolvedValue(service)
  vi.spyOn(runtime, 'detectProjectLaunchContext').mockRejectedValue(new Error('probe unavailable'))
  const commands: { argv: string[]; cwd: string | undefined; hasCatalog: boolean }[] = []
  runtime.setPtyController({
    spawn: async (options) => {
      if (!options.launchRuntime) {
        throw new Error('missing execution host launch runtime')
      }
      const tokens = tokenizeStartupCommand(
        options.command ?? '',
        agentLaunchQuotingShell(options.launchRuntime)
      )
      if (!tokens.ok) {
        throw new Error(tokens.error)
      }
      commands.push({
        argv: tokens.tokens,
        cwd: options.cwd,
        hasCatalog: 'launchCatalog' in options
      })
      throw new Error('fixture stopped at the process boundary')
    },
    write: () => true,
    kill: () => true,
    getForegroundProcess: async () => null
  })
  return {
    runtime,
    db,
    settings,
    commands,
    start: (model: string, effort: string, on?: string) => {
      const task = db.createTask({ spec: 'Report the chosen reasoning effort', runId: run.id })
      return harness.call(
        'orchestration.workerStart',
        {
          task: task.id,
          from: coordinator,
          worktree: on ? 'id:remote-workspace' : 'current',
          agent: 'grok',
          model,
          effort,
          ...(on ? { on } : {})
        },
        on
          ? {
              ...ctx,
              orchestrationMutation: {
                callerFingerprint: 'coordinator',
                requestId: task.id,
                method: 'orchestration.workerStart',
                payloadHash: task.id
              }
            }
          : ctx
      )
    }
  }
}

it('preserves a discovered effort through worker-start and raw argument precedence to the process boundary', async () => {
  const worker = await setupWorker([
    {
      id: 'deepseek-flash',
      label: 'DeepSeek Flash',
      isDefault: true,
      efforts: [
        { value: 'max', label: 'Max' },
        { value: 'high', label: 'High' },
        { value: 'low', label: 'Low' }
      ]
    }
  ])
  worker.settings.agentDefaultArgs = { grok: '--reasoning-effort medium' }
  await expect(worker.start('deepseek-flash', 'max')).resolves.toMatchObject({
    state: 'failed',
    lastError: 'fixture stopped at the process boundary'
  })
  expect(worker.commands[0].argv.slice(0, 5)).toEqual([
    'grok',
    '-m',
    'deepseek-flash',
    '--reasoning-effort',
    'max'
  ])
  expect(worker.commands[0].argv.filter((token) => token === '--reasoning-effort')).toHaveLength(1)
  expect(worker.commands[0].argv).not.toContain('medium')
  expect(worker.commands[0]).toMatchObject({ cwd: root, hasCatalog: false })

  await expect(worker.start('deepseek-flash', 'medium')).rejects.toMatchObject({
    code: 'invalid_argument',
    message: 'Agent grok model deepseek-flash does not support effort medium.'
  })
  worker.settings.agentCmdOverrides = { grok: 'grok --reasoning-effort high' }
  await expect(worker.start('deepseek-flash', 'max')).resolves.toMatchObject({
    state: 'failed',
    lastError: 'Could not build launch command for grok.'
  })
  expect(worker.commands).toHaveLength(1)
})

it('leaves a federated Grok effort to the execution host without carrying a local catalog over RPC', async () => {
  const worker = await setupWorker([])
  vi.spyOn(worker.runtime, 'resolveOrchestrationWorkerServer').mockResolvedValue({
    environmentId: 'env-worker',
    name: 'worker-host',
    peerFingerprint: 'worker-fingerprint',
    pairingRevision: 1
  })
  const requests: unknown[] = []
  vi.spyOn(worker.runtime, 'callOrchestrationWorkerServer').mockImplementation(
    async (_environment, method, payload) => {
      if (method === 'status.get') {
        return {
          runtimeId: 'worker-runtime',
          capabilities: [
            ORCHESTRATION_CONTRACT_RUNTIME_CAPABILITY,
            ORCHESTRATION_FEDERATION_RUNTIME_CAPABILITY,
            ORCHESTRATION_WORKER_LAUNCH_PREFERENCES_RUNTIME_CAPABILITY
          ]
        }
      }
      if (
        method !== 'orchestration.federationAttachStart' ||
        !payload ||
        typeof payload !== 'object' ||
        !('dispatchId' in payload)
      ) {
        throw new Error('unexpected remote request')
      }
      requests.push(JSON.parse(JSON.stringify(payload)))
      return {
        dispatchId: payload.dispatchId,
        state: 'failed',
        failedStage: 'terminal_create',
        lastError: 'execution-host fixture reached'
      }
    }
  )
  await expect(worker.start('deepseek-flash', 'max', 'worker-host')).resolves.toMatchObject({
    state: 'failed',
    lastError: 'execution-host fixture reached'
  })
  expect(requests).toHaveLength(1)
  expect(requests[0]).toMatchObject({
    agent: 'grok',
    model: 'deepseek-flash',
    effort: 'max',
    worktree: 'id:remote-workspace'
  })
  expect(requests[0]).not.toHaveProperty('launchCatalog')
  expect(worker.commands).toHaveLength(0)
})

it('uses known menus for built-in and empty-effort models while keeping unknown efforts on the fallback', async () => {
  const worker = await setupWorker([
    {
      id: 'grok-4.7',
      label: 'Grok 4.7',
      isDefault: true,
      efforts: [{ value: 'low', label: 'Low' }]
    },
    { id: 'no-reasoning', label: 'No reasoning', isDefault: false, efforts: [] },
    {
      id: 'unknown-reasoning',
      label: 'Unknown reasoning',
      isDefault: false,
      efforts: [],
      effortsKnown: false
    }
  ])
  await expect(worker.start('grok-4.7', 'medium')).rejects.toMatchObject({
    code: 'invalid_argument',
    message: 'Agent grok model grok-4.7 does not support effort medium.'
  })
  await expect(worker.start('no-reasoning', 'high')).rejects.toMatchObject({
    code: 'invalid_argument',
    message: 'Agent grok model no-reasoning does not support effort high.'
  })
  await expect(worker.start('unknown-reasoning', 'max')).rejects.toMatchObject({
    code: 'invalid_argument',
    message: 'Agent grok model unknown-reasoning does not support effort max.'
  })
  await expect(worker.start('unknown-reasoning', 'high')).resolves.toMatchObject({
    state: 'failed',
    lastError: 'fixture stopped at the process boundary'
  })
  expect(worker.commands[0].argv.slice(0, 5)).toEqual([
    'grok',
    '-m',
    'unknown-reasoning',
    '--reasoning-effort',
    'high'
  ])
  vi.mocked(worker.runtime.structuredAgentModelCatalog).mockRejectedValue(
    new Error('catalog unavailable')
  )
  await expect(worker.start('grok-4.7', 'max')).rejects.toMatchObject({
    code: 'invalid_argument',
    message: 'Agent grok model grok-4.7 does not support effort max.'
  })
  await expect(worker.start('grok-4.7', 'high')).resolves.toMatchObject({
    state: 'failed',
    lastError: 'fixture stopped at the process boundary'
  })
  expect(worker.commands[1].argv.slice(0, 5)).toEqual([
    'grok',
    '-m',
    'grok-4.7',
    '--reasoning-effort',
    'high'
  ])
  expect(worker.commands).toHaveLength(2)
})
