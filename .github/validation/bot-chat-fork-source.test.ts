import { join } from 'node:path'
import { writeFile } from 'node:fs/promises'
import { afterEach, expect, it, vi } from 'vitest'
import { folderWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { AGENT_JOURNAL_THREAD_SCOPE } from '../../../../shared/agent-session/journal/agent-session-journal-types'
import { agentJournalItemKey } from '../../../../shared/agent-session/journal/agent-session-journal-item-key'
import { formatBotChats, type BotChatsResult } from '../../../../cli/bots/bot-chats-format'
import { makeTestBot } from '../../../bots/bot.test-fixture'
import { setStructuredAgentSessionHost } from '../../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { resolveStructuredAgentSessionForkIntent } from '../../../native-chat/agent-session-wire/acquisition/structured-agent-session-fork-intent'
import {
  createQueuedMessageTestRig,
  QUEUED_RIG_CALLER,
  type QueuedMessageTestRig
} from '../../../native-chat/agent-session-wire/host/testing/structured-agent-session-queued-message-rig.test-fixture'
import {
  HOST_TEST_NOW,
  hostTestAttachParams,
  hostTestOperationId
} from '../../../native-chat/agent-session-wire/host/testing/structured-agent-session-host-test-data.test-fixture'
import { OrchestrationDb } from '../../orchestration/db/orchestration-db'
import { OrcaRuntimeService } from '../../orca-runtime'
import { RpcDispatcher } from '../dispatcher'
import { BOT_METHODS } from './bots'

const SOURCE = '00000000-0000-4000-8000-000000000001'
const FORK = '00000000-0000-4000-8000-000000000002'
let rig: QueuedMessageTestRig | undefined
let db: OrchestrationDb | undefined

afterEach(async () => {
  setStructuredAgentSessionHost(null)
  vi.restoreAllMocks()
  db?.close()
  await rig?.dispose()
})

it('identifies a real persisted fork through bots.chats and the CLI without changing its history', async () => {
  let now = HOST_TEST_NOW
  rig = await createQueuedMessageTestRig({
    sessionId: SOURCE,
    restartable: true,
    now: () => now,
    hostDeps: { resolveWorkspacePath: async () => rig?.root ?? process.cwd() },
    location: {
      executionHostId: 'local',
      wslDistro: null,
      workspaceId: folderWorkspaceKey('fork-list-home'),
      workspaceKind: 'folder'
    },
    wrapAdapter: (adapter) => ({
      ...adapter,
      copyConversation: async () => ({ sessionId: '019fd532-7c11-7a90-b6de-4e1a2c3d5f61' })
    })
  })
  await rig.store.updateRecord(SOURCE, { kind: 'name', name: 'Review release notes', now })
  const sent = await rig.workingSend()
  const record = rig.store.requireWritableRecord(SOURCE)
  const reply = {
    provider: 'codex' as const,
    threadId: record.providerHandleChain.at(-1)!.handle.nativeId,
    turnId: 'source-turn',
    ordinal: 1
  }
  rig.providerEvents().appendItem(
    reply,
    {
      kind: 'message',
      role: 'assistant',
      state: 'completed',
      blocks: [{ type: 'text', text: 'SOURCE_REPLY' }]
    },
    { turnScope: AGENT_JOURNAL_THREAD_SCOPE }
  )
  await rig.host.flushStreamedEvents(SOURCE)
  await rig.settleAccepted(sent, 'source-turn')
  now += 1_000
  const intent = await resolveStructuredAgentSessionForkIntent({
    host: rig.host,
    agent: record.provider,
    location: record.location,
    forkFrom: { sessionId: SOURCE, throughItemId: agentJournalItemKey(reply) },
    envelope: { sessionId: FORK, clientOperationId: hostTestOperationId() }
  })
  expect(
    await rig.host.attach(
      QUEUED_RIG_CALLER,
      hostTestAttachParams(null, {
        providerHandle: undefined,
        location: record.location,
        ...intent
      })
    )
  ).toMatchObject({ ok: true })
  const history = await rig.host.history({ sessionId: FORK, direction: 'tail' })
  expect(history.ok).toBe(true)
  expect(JSON.stringify(history)).toContain('SOURCE_REPLY')
  expect(rig.store.requireWritableRecord(FORK).forkedFrom?.sessionId).toBe(SOURCE)

  setStructuredAgentSessionHost(rig.host)
  db = new OrchestrationDb(join(rig.root, 'orchestration.db'))
  const runtime = new OrcaRuntimeService(null)
  runtime.setOrchestrationDb(db)
  vi.spyOn(runtime, 'ensureStructuredAgentSessionHost').mockResolvedValue(undefined)
  const bot = makeTestBot({
    id: 'fork-list-bot',
    name: 'Release helper',
    agent: 'codex',
    folderWorkspaceId: 'fork-list-home',
    chatSessionId: null
  })
  vi.spyOn(runtime.bots, 'enabled').mockReturnValue(true)
  vi.spyOn(runtime.bots, 'list').mockReturnValue([bot])
  const dispatcher = new RpcDispatcher({ runtime, methods: BOT_METHODS })
  const response = await dispatcher.dispatch(
    {
      id: 'fork-list',
      authToken: 'local',
      method: 'bots.chats',
      params: { botId: bot.id, all: true }
    },
    { caller: { kind: 'desktop' } }
  )
  expect(response.ok).toBe(true)
  if (!response.ok) throw new Error(JSON.stringify(response))
  // SAFETY: the real bots.chats response is the CLI input; this diagnostic also checks its rows below.
  const result = response.result as BotChatsResult
  const source = result.chats.find((chat) => chat.id === SOURCE)!
  const fork = result.chats.find((chat) => chat.id === FORK)!
  const text = formatBotChats(result, now)
  console.info('FORK_LIST_DIAGNOSTIC', JSON.stringify({ source, fork, text }))
  if (process.env.ORCA_FORK_EVIDENCE) {
    await writeFile(process.env.ORCA_FORK_EVIDENCE, JSON.stringify({ source, fork, text }))
  }
  expect(source.forkOf).toBeUndefined()
  expect(source).toMatchObject({ id: SOURCE, title: 'Review release notes', closed: false })
  expect(fork).toMatchObject({ id: FORK, title: 'Review release notes', closed: false })
  expect(fork.forkOf).toBe(SOURCE)
  expect(text).toContain(`(fork of chat:${SOURCE})`)
  expect(JSON.stringify(await rig.host.history({ sessionId: FORK, direction: 'tail' }))).toContain(
    'SOURCE_REPLY'
  )
})
