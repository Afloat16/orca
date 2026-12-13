import { afterEach, describe, expect, it } from 'vitest'
import { OrchestrationDb } from '../orchestration-db'
import { importRemoteOwnedItem } from '../remote-owned/remote-owned-import'
import { openRemoteRunLink, remoteServerPin } from '../remote-owned/remote-run-links'
import { recordRemoteStart, reserveRemotePlacement } from '../remote-owned/remote-placements'
import { recordRemoteDispatchState } from '../remote-owned/remote-dispatch-records'
import { setRunArchived } from './run-archive'

const server = { environmentId: 'test-server', name: 'test server', peerFingerprint: 'test-peer' }
let db: OrchestrationDb | undefined
afterEach(() => db?.close())

function setup() {
  const database = new OrchestrationDb(':memory:')
  db = database
  const run = database.createRun({
    objective: 'paired work',
    coordinatorHandle: 'coordinator',
    coordinatorPaneKey: 'pane'
  })
  const task = database.createTask({ runId: run.id, spec: 'work' })
  const link = openRemoteRunLink(database, run.id, server)
  const archive = () => setRunArchived(database, run.id, run.consumer_generation, true)
  return { db: database, run, task, link, archive }
}

describe('Run archives with paired work', () => {
  it('makes a reserved start and an accepted attempt retry visible in their own transaction', () => {
    const { db, run, task, link, archive } = setup()
    const reserve = (requestKey: string, retryOf?: string) =>
      reserveRemotePlacement(db, {
        link,
        taskId: task.id,
        requestKey,
        retryOf,
        creator: { kind: 'system' }
      })
    archive()
    reserve('first-start')
    expect(db.getRun(run.id)?.archived_at).toBeNull()
    expect(archive).toThrow('remote_placements')
    recordRemoteStart(db, {
      conversationId: link.conversation_id,
      taskId: task.id,
      dispatchId: 'remote-worker',
      requestKey: 'first-start'
    })
    expect(archive).toThrow('remote_dispatches')
    recordRemoteDispatchState(db, 'remote-worker', {
      status: 'failed',
      worker_state: 'failed',
      last_failure: 'failed task',
      agent: null
    })
    expect(
      db.settleRemoteAttemptResult({
        taskId: task.id,
        dispatchId: 'remote-worker',
        outcome: 'failed',
        result: 'failed task',
        correctedUnobservedPrompt: false
      }).action
    ).toBe('settled')
    const archivedAt = archive().run.archived_at
    db.db.exec('BEGIN IMMEDIATE')
    try {
      reserve('retry-start', 'remote-worker')
      expect(db.getRun(run.id)?.archived_at).toBeNull()
    } finally {
      db.db.exec('ROLLBACK')
    }
    expect(db.getRun(run.id)?.archived_at).toBe(archivedAt)
    expect(db.getTask(task.id)?.status).toBe('failed')
    reserve('retry-start', 'remote-worker')
    expect(db.getRun(run.id)?.archived_at).toBeNull()
    expect(db.getTask(task.id)?.status).toBe('dispatched')
  })

  it('keeps imported terminal history archived and shows actual active queue state', () => {
    const { db, run, task, link, archive } = setup()
    reserveRemotePlacement(db, {
      link,
      taskId: task.id,
      requestKey: 'old-start',
      creator: { kind: 'system' }
    })
    recordRemoteStart(db, {
      conversationId: link.conversation_id,
      taskId: task.id,
      dispatchId: 'old-worker',
      requestKey: 'old-start'
    })
    recordRemoteDispatchState(db, 'old-worker', {
      status: 'failed',
      worker_state: 'failed',
      last_failure: 'old failure',
      agent: null
    })
    expect(
      db.settleRemoteAttemptResult({
        taskId: task.id,
        dispatchId: 'old-worker',
        outcome: 'failed',
        result: 'old failure',
        correctedUnobservedPrompt: false
      }).action
    ).toBe('settled')
    const archivedAt = archive().run.archived_at
    function importState(sequence: number, id: string, status: 'completed' | 'dispatched') {
      const messageId = `state-${sequence}`
      return importRemoteOwnedItem(db, remoteServerPin(server), {
        conversationId: link.conversation_id,
        sequence,
        messageId,
        kind: 'worker_state',
        payload: JSON.stringify({
          v: 1,
          id: messageId,
          homeRunId: run.id,
          peerRunId: 'peer-run',
          dispatch: {
            id,
            taskId: task.id,
            status,
            workerState: status === 'completed' ? 'succeeded' : 'ready',
            lastFailure: null,
            agent: null
          },
          task: { status, result: status === 'completed' ? 'past result' : null },
          correctedUnobservedPrompt: false,
          removed: null
        })
      })
    }
    importState(1, 'historical-worker', 'completed')
    expect(db.getRun(run.id)?.archived_at).toBe(archivedAt)
    expect(db.getTask(task.id)).toMatchObject({ status: 'completed', result: 'past result' })
    expect(db.listRuns().runs.some((item) => item.id === run.id)).toBe(false)
    importState(2, 'new-worker', 'dispatched')
    expect(db.getRun(run.id)?.archived_at).toBeNull()
    expect(archive).toThrow('remote_dispatches')
  })
})
