import { afterEach, expect, it } from 'vitest'
import { agentJournalItemKey } from '../../../../../shared/agent-session/journal/agent-session-journal-item-key'
import {
  AGENT_JOURNAL_THREAD_SCOPE,
  type AgentJournalItemBody
} from '../../../../../shared/agent-session/journal/agent-session-journal-types'
import { StructuredAgentSessionLiveTextRows } from '../../journal-ingress/structured-agent-session-live-text-rows'
import {
  HOST_TEST_SESSION as SESSION,
  HOST_TEST_THREAD as THREAD
} from './structured-agent-session-host-test-data.test-fixture'
import {
  createQueuedMessageTestRig,
  type QueuedMessageTestRig
} from './structured-agent-session-queued-message-rig.test-fixture'

let rig: QueuedMessageTestRig | undefined
let live: StructuredAgentSessionLiveTextRows | undefined

afterEach(async () => {
  live?.dispose()
  live = undefined
  await rig?.dispose()
  rig = undefined
})

it('reads a working reply between saves without flushing it to the journal', async () => {
  rig = await createQueuedMessageTestRig({ agent: 'claude' })
  const send = await rig.workingSend()
  await rig.settleAccepted(send, 'read-turn')
  const events = rig.providerEvents()
  events.appendItem(
    { provider: 'claude', sessionId: THREAD, uuid: 'read-turn' },
    { kind: 'turn', turnId: 'read-turn', state: 'running' },
    { turnScope: AGENT_JOURNAL_THREAD_SCOPE }
  )
  const identity = { provider: 'claude', sessionId: THREAD, uuid: 'streamed-reply' } as const
  let text = 'The saved opening.'
  const body = (value: string): AgentJournalItemBody => ({
    kind: 'message',
    role: 'assistant',
    blocks: [{ type: 'text', text: value }]
  })
  // Read the same in-memory reply as the visible chat, without changing its durable checkpoint.
  live = new StructuredAgentSessionLiveTextRows(
    events,
    (_key, maxLength) => (text.length <= maxLength ? text : undefined),
    (_key, value) => body(value)
  )
  events.appendItem(
    identity,
    body(text),
    { turnScope: AGENT_JOURNAL_THREAD_SCOPE },
    live.committed('reply')
  )
  expect(await events.written!()).toEqual({ ok: true })

  text = 'The saved opening. The next paragraph is already visible.'
  expect(await rig.host.reads.agentReadPage(SESSION, 1)).toEqual({
    entries: [
      {
        kind: 'message',
        role: 'assistant',
        text: 'The saved opening. The next paragraph is already visible.'
      }
    ],
    limited: true,
    state: 'working'
  })
  expect((await rig.journal().reads.item(agentJournalItemKey(identity)))?.body).toEqual({
    kind: 'message',
    role: 'assistant',
    blocks: [{ type: 'text', text: 'The saved opening.' }]
  })

  events.appendItem(identity, body(text), { turnScope: AGENT_JOURNAL_THREAD_SCOPE })
  expect(await events.written!()).toEqual({ ok: true })
  live.dispose()
  expect((await rig.host.reads.agentReadPage(SESSION, 1)).entries).toEqual([
    {
      kind: 'message',
      role: 'assistant',
      text: 'The saved opening. The next paragraph is already visible.'
    }
  ])
})
