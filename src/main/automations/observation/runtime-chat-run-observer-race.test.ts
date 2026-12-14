import { afterEach, expect, it } from 'vitest'
import { setImmediate } from 'node:timers/promises'
import type { AutomationRun } from '../../../shared/automations/history/automation-run'
import type {
  AgentJournalRenderItem,
  AgentJournalSnapshot
} from '../../../shared/agent-session/journal/agent-session-journal-types'
import type { OrcaRuntimeService } from '../../runtime/orca-runtime'
import type { JournalPublication } from '../../native-chat/agent-session-wire/host/structured-agent-session-conversations'
import { setStructuredAgentSessionHost } from '../../native-chat/agent-session-wire/host/structured-agent-session-registry'
import { automationRunOperationId } from '../launch/automation-run-operation'
import { observeAutomationChatRun } from './runtime-chat-run-observer'

afterEach(() => setStructuredAgentSessionHost(null))

it('settles a committed turn when a later point read overtakes the running snapshot', async () => {
  const now = Date.now()
  const run: AutomationRun = {
    id: 'run-1',
    automationId: 'automation-1',
    title: 'Daily report',
    scheduledFor: now,
    createdAt: now,
    startedAt: now,
    dispatchedAt: now,
    status: 'dispatched',
    trigger: 'manual',
    workspaceId: 'ws-1',
    sessionKind: 'chat',
    chatSessionId: 'chat-1',
    terminalSessionId: null,
    terminalPaneKey: null,
    terminalPtyId: null,
    outputSnapshot: null,
    precheckResult: null,
    usage: null,
    error: null
  }
  const messageId = automationRunOperationId(run, 'reuse-send')
  const submission = {
    clientMessageId: messageId,
    fence: 1,
    payloadFingerprint: '',
    dispatchState: 'accepted' as const,
    providerItemId: 'provider-user-1',
    reason: null,
    submittedAt: now,
    resolvedAt: now
  }
  const runningTurn: AgentJournalRenderItem = {
    itemId: 'turn-1',
    revision: 1,
    sequence: 1,
    observedAt: now,
    body: {
      kind: 'turn',
      turnId: 'provider-turn-1',
      userItemId: 'provider-user-1',
      state: 'running'
    }
  }
  const completedTurn: AgentJournalRenderItem = {
    ...runningTurn,
    revision: 2,
    body: {
      kind: 'turn',
      turnId: 'provider-turn-1',
      userItemId: 'provider-user-1',
      state: 'completed',
      outcome: 'success'
    }
  }
  let snapshot: AgentJournalSnapshot = {
    sessionId: 'chat-1',
    cursor: { epoch: 'e1', sequence: 1 },
    submissions: [submission],
    items: [runningTurn]
  }
  const readingTurn = Promise.withResolvers<void>()
  const releaseTurn = Promise.withResolvers<void>()
  let publish: ((hint: JournalPublication) => void) | undefined
  const source = {}
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: only the journal point reads the observer uses.
  const journal = {
    queuedMessages: { get: async () => undefined },
    reads: {
      submission: async () => submission,
      canonicalItemId: async (id: string) => id,
      item: async () => {
        readingTurn.resolve()
        await releaseTurn.promise
        return completedTurn
      }
    }
  } as unknown as NonNullable<JournalPublication['journal']>
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the actual observer runs against controlled asynchronous journal reads.
  setStructuredAgentSessionHost({
    automationRun: async () => snapshot,
    queuedSendAnswer: async () => null,
    observeConversationPublications: (
      _id: string,
      observer: { next: (hint: JournalPublication) => void }
    ) => {
      publish = observer.next
      queueMicrotask(() =>
        observer.next({ kind: 'reset', journal, source, cursor: snapshot.cursor })
      )
      return () => {
        publish = undefined
      }
    }
  } as never)
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the stored reuse receipt is the only launch state this observer reads.
  const runtime = {
    ensureStructuredAgentSessionHost: async () => {},
    openAgentSessionRecordStore: async () => ({
      getOperationRow: (_caller: string, id: string) =>
        id === messageId ? { outcome: { status: 'succeeded', sessionId: 'chat-1' } } : undefined,
      getConversation: () => ({ provider: 'claude', location: { workspaceId: 'ws-1' } })
    })
  } as unknown as OrcaRuntimeService
  const controller = new AbortController()
  let result: Awaited<ReturnType<typeof observeAutomationChatRun>> | undefined
  const observing = observeAutomationChatRun(runtime, run, controller.signal)
    .then((value) => {
      result = value
    })
    .catch((error: unknown) => {
      if (!controller.signal.aborted) {
        throw error
      }
    })
  try {
    await readingTurn.promise
    snapshot = { ...snapshot, cursor: { epoch: 'e1', sequence: 2 }, items: [completedTurn] }
    // The completion commits while the older running snapshot's fingerprint read is pending.
    publish?.({
      kind: 'commit',
      journal,
      source,
      cursor: snapshot.cursor,
      commit: {
        cursor: snapshot.cursor,
        inputChanged: false,
        keys: [],
        items: [{ itemId: 'turn-1', deleted: false, revision: 2, sequence: 1, sequenceIndex: 0 }],
        inputKeys: [],
        effects: [],
        publication: { items: [completedTurn], cards: [], receipts: [] }
      }
    })
    releaseTurn.resolve()
    await setImmediate()
    expect(result?.status).toBe('completed')
  } finally {
    controller.abort()
    await observing
  }
})
