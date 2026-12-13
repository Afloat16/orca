// @orca-isolated-worker -- Validation-only capture of the reopened production read path.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { publicLineageFixture, LINEAGE_PARENT, LINEAGE_CHILD, canonicalChatRow } from '../../workspaces/process-listing/runtime-agent-lineage.test-fixture'
import { agentSessionRecordFixture } from '../../../native-chat/testing/agent-session-record-test-fixture'
import { seedTestAgentSessionRecordStore } from '../../agent-session/records/agent-session-record-store-persistence.test-fixture'
import { openTestAgentSessionRecordStore, closeTestAgentSessionDatabase } from '../../agent-session/records/agent-session-record-store-test-harness'
import { conversationRecordReader } from '../addressing/session-lineage/structured-session-lineage'
import { structuredAgentSessionTabId } from '../../../../shared/agent-session/view/structured-agent-session-projection'

it('captures the real reopened host projection for the unchanged renderer', async () => {
  const phase = process.env.ORCA_LINEAGE_PHASE
  expect(['before', 'after']).toContain(phase)
  const directory = mkdtempSync(join(tmpdir(), 'orca-lineage-visual-'))
  const worktreeId = 'folder:lineage'
  const ids = [LINEAGE_PARENT, LINEAGE_CHILD]
  await seedTestAgentSessionRecordStore(directory, {
    records: ids.map(sessionId => agentSessionRecordFixture({ sessionId, location: { workspaceId: worktreeId } })),
    sessionTabs: ids.map(sessionId => ({ sessionId, tabId: structuredAgentSessionTabId(sessionId) }))
  })
  let store = await openTestAgentSessionRecordStore(directory)
  const fixture = publicLineageFixture(worktreeId, { dbPath: join(directory, 'orchestration.sqlite'), getSessionRecords: () => conversationRecordReader(store) })
  try {
    fixture.db.completeDispatch(fixture.dispatch.id)
    fixture.db.db.prepare('UPDATE dispatch_contexts SET completed_at = ? WHERE id = ?').run('2000-01-01T00:00:00.000Z', fixture.dispatch.id)
    await closeTestAgentSessionDatabase(directory)
    fixture.reopen()
    store = await openTestAgentSessionRecordStore(directory)
    const queries: string[] = []
    const prepare = fixture.db.db.prepare.bind(fixture.db.db)
    const observe = vi.spyOn(fixture.db.db, 'prepare').mockImplementation(sql => {
      if (sql.includes('FROM json_each(?) requested JOIN dispatch_contexts')) queries.push(sql)
      return prepare(sql)
    })
    const contexts = fixture.projection.buildByPaneKey() ?? {}
    const agents = fixture.build().agents
    observe.mockRestore()
    const plans = [...new Set(queries)].map(sql => prepare('EXPLAIN QUERY PLAN ' + sql).all('[]').map(row => String(row.detail)))
    const parent = contexts[canonicalChatRow(LINEAGE_CHILD)]?.parentPaneKey ?? null
    expect(parent).toBe(phase === 'after' ? canonicalChatRow(LINEAGE_PARENT) : null)
    if (phase === 'after') {
      expect(plans.some(plan => plan.some(detail => /SEARCH.*idx_dispatch_assignee_orca_session_id/.test(detail)))).toBe(true)
      expect(contexts[canonicalChatRow(LINEAGE_CHILD)]?.attention).toBeUndefined()
    }
    const proof = { phase, worktreeId, sessions: ids.map(sessionId => ({ sessionId, tabId: store.getSessionTabId(sessionId) })), contexts, agents, plans }
    writeFileSync(join(process.env.RUNNER_TEMP!, `orca-lineage-${phase}.json`), JSON.stringify(proof, null, 2))
    console.log(JSON.stringify({ phase, parentPaneKey: parent, currentStates: agents.map(row => row.state), plans }))
  } finally {
    fixture.db.close()
    await closeTestAgentSessionDatabase(directory)
    rmSync(directory, { recursive: true, force: true })
  }
})
