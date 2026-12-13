import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { OrchestrationDb } from '../orchestration-db'
import { listRetiredRunCandidates } from '../maintenance/settled-run-retention'
import { retireSettledRun } from '../maintenance/settled-run-retirement'
import { setRunArchived } from './run-archive'

let directory: string
let path: string
let db: OrchestrationDb
const old = '2000-01-01 00:00:00'
const noLiveParty = {
  isLiveHandle: () => false,
  isLivePane: () => false,
  waitedMailboxes: () => []
}

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), 'orca-run-archive-'))
  path = join(directory, 'orchestration.db')
  db = new OrchestrationDb(path)
})
afterEach(() => {
  db.close()
  rmSync(directory, { recursive: true, force: true })
})

function createRun(objective: string) {
  return db.createRun({ objective, coordinatorHandle: 'coordinator', coordinatorPaneKey: 'pane' })
}

function runIds(params: Parameters<OrchestrationDb['listRuns']>[0] = {}) {
  return db
    .listRuns(params)
    .runs.filter((run) => run.legacy === 0)
    .map((run) => run.id)
}

describe('reversible Run archives', () => {
  it('pages visible Runs before limiting, preserves trial work on disk, and restores idempotently', () => {
    const trial = createRun('trial one')
    const superseded = createRun('trial two')
    const chosen = createRun('chosen plan')
    for (const [index, run] of [trial, superseded, chosen].entries()) {
      db.db
        .prepare('UPDATE runs SET created_at = ? WHERE id = ?')
        .run(`2030-01-0${index + 1} 00:00:00`, run.id)
    }
    const finished = db.createTask({ runId: superseded.id, spec: 'Keep the experiment output' })
    const dispatch = db.createDispatchContext({
      taskId: finished.id,
      assigneeHandle: 'worker',
      creator: { kind: 'system' },
      maxDepth: 4
    })
    db.updateTaskStatus(finished.id, 'completed', 'experiment result')
    db.storeWorkerTerminalArchive({
      dispatchId: dispatch.id,
      resourceId: 'resource',
      kind: 'terminal_tail',
      content: 'saved output'
    })
    const draft = db.createTask({ runId: superseded.id, spec: 'Unstarted alternative' })
    const mail = db.insertMessage({
      runId: superseded.id,
      from: 'worker',
      to: `run:${superseded.id}`,
      subject: 'Keep this report'
    })
    const before = {
      task: db.getTask(finished.id),
      draft: db.getTask(draft.id),
      dispatch: db.getDispatchContextById(dispatch.id),
      mail: db.getMessageById(mail.id),
      output: db.getWorkerTerminalArchive(dispatch.id)
    }

    const archived = setRunArchived(db, superseded.id, superseded.consumer_generation, true)
    expect(archived.changed).toBe(true)
    expect(archived.run.archived_at).toMatch(/Z$/)
    expect(setRunArchived(db, superseded.id, superseded.consumer_generation, true)).toEqual({
      ...archived,
      changed: false
    })
    expect(runIds()).toEqual([chosen.id, trial.id])
    const first = db.listRuns({ limit: 1 })
    expect(first.runs.map((run) => run.id)).toEqual([chosen.id])
    const second = db.listRuns({ limit: 1, cursor: first.nextCursor! })
    expect(second.runs.map((run) => run.id)).toEqual([trial.id])
    expect(db.listRuns({ limit: 10, cursor: second.nextCursor! }).nextCursor).toBeNull()
    expect(runIds({ includeArchived: true })).toEqual([chosen.id, superseded.id, trial.id])
    const all = db.listRuns({ limit: 1, includeArchived: true })
    expect(() => db.listRuns({ limit: 1, cursor: all.nextCursor! })).toThrow(
      'different --include-archived'
    )
    expect(
      db.listRuns({ limit: 1, includeArchived: true, cursor: all.nextCursor! }).runs[0]?.id
    ).toBe(superseded.id)
    expect(() =>
      db.listRuns({ limit: 1, includeArchived: true, cursor: first.nextCursor! })
    ).toThrow('different --include-archived')
    db.close()
    db = new OrchestrationDb(path)
    expect(runIds()).toEqual([chosen.id, trial.id])
    expect({
      task: db.getTask(finished.id),
      draft: db.getTask(draft.id),
      dispatch: db.getDispatchContextById(dispatch.id),
      mail: db.getMessageById(mail.id),
      output: db.getWorkerTerminalArchive(dispatch.id)
    }).toEqual(before)
    expect(setRunArchived(db, superseded.id, superseded.consumer_generation, false).changed).toBe(
      true
    )
    expect(setRunArchived(db, superseded.id, superseded.consumer_generation, false).changed).toBe(
      false
    )
    expect(runIds()).toEqual([chosen.id, superseded.id, trial.id])
  })

  it('refuses active work and pending decisions without effects, and restores visibility for new work', () => {
    const run = createRun('work and decisions')
    const task = db.createTask({ runId: run.id, spec: 'work' })
    const dispatch = db.createDispatchContext({
      taskId: task.id,
      assigneeHandle: 'worker',
      creator: { kind: 'system' },
      maxDepth: 4
    })
    const before = db.getRun(run.id)
    const archive = () => setRunArchived(db, run.id, run.consumer_generation, true)
    expect(archive).toThrow('dispatch_contexts')
    expect(db.getRun(run.id)).toEqual(before)
    db.updateTaskStatus(task.id, 'completed')
    archive()
    const { question } = db.createQuestion({
      runId: run.id,
      dispatchId: dispatch.id,
      askerHandle: 'worker',
      question: 'Which result should I keep?'
    })
    expect(db.getRun(run.id)?.archived_at).toBeNull()
    expect(archive).toThrow('question_threads')
    db.answerQuestion({
      messageId: question.message_id,
      runId: run.id,
      consumerGeneration: run.consumer_generation,
      body: 'Keep both'
    })
    archive()
    const planned = db.createTask({ runId: run.id, spec: 'Next draft' })
    expect(db.getRun(run.id)?.archived_at).not.toBeNull()
    const gate = db.createGate({ taskId: planned.id, question: 'Proceed?' })
    expect(db.getRun(run.id)?.archived_at).toBeNull()
    expect(archive).toThrow('decision_gates')
    db.resolveGate(gate.id, 'yes')
    archive()
    expect(() => setRunArchived(db, run.id, run.consumer_generation + 1, false)).toThrow(
      'Another session'
    )
    expect(db.getRun(run.id)?.archived_at).not.toBeNull()
    db.createDispatchContext({
      taskId: planned.id,
      assigneeHandle: 'another-worker',
      creator: { kind: 'system' },
      maxDepth: 4
    })
    expect(db.getRun(run.id)?.archived_at).toBeNull()
    expect(runIds()).toContain(run.id)
  })

  it('keeps archived history out of automatic retirement, including a previously selected candidate', () => {
    const run = createRun('retained history')
    db.db
      .prepare('UPDATE runs SET created_at = ?, updated_at = ? WHERE id = ?')
      .run(old, old, run.id)
    expect(listRetiredRunCandidates(db, '', 100).candidates).toContain(run.id)
    setRunArchived(db, run.id, run.consumer_generation, true)
    db.db.prepare('UPDATE runs SET updated_at = ? WHERE id = ?').run(old, run.id)
    expect(listRetiredRunCandidates(db, '', 100).candidates).not.toContain(run.id)
    expect(retireSettledRun(db, run.id, noLiveParty).next()).toEqual({ done: true, value: false })
    expect(db.getRun(run.id)?.objective).toBe('retained history')
    setRunArchived(db, run.id, run.consumer_generation, false)
    expect(listRetiredRunCandidates(db, '', 100).candidates).not.toContain(run.id)
    db.db.prepare('UPDATE runs SET updated_at = ? WHERE id = ?').run(old, run.id)
    expect(listRetiredRunCandidates(db, '', 100).candidates).toContain(run.id)
    const retirement = retireSettledRun(db, run.id, noLiveParty)
    let step = retirement.next()
    while (!step.done) {
      step = retirement.next()
    }
    expect(step.value).toBe(true)
    expect(db.getRun(run.id)).toBeUndefined()
  })

  it('opens the previous schema without losing existing work or advancing the Run consumer', () => {
    const run = createRun('created before archives existed')
    const task = db.createTask({ runId: run.id, spec: 'keep this plan' })
    // Reproduce the preceding persisted schema, not a mocked migration or an older live database.
    for (const row of db.db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'trigger'")
      .all()) {
      if (typeof row.name === 'string' && /^run_archive_[a-z_]+$/.test(row.name)) {
        db.db.exec(`DROP TRIGGER ${row.name}`)
      }
    }
    db.db.exec('DROP INDEX idx_runs_visible_created; ALTER TABLE runs DROP COLUMN archived_at')
    db.close()
    db = new OrchestrationDb(path)
    expect(db.getRun(run.id)).toMatchObject({
      objective: run.objective,
      archived_at: null,
      consumer_generation: run.consumer_generation
    })
    expect(db.getTask(task.id)).toEqual(task)
    expect(setRunArchived(db, run.id, run.consumer_generation, true).changed).toBe(true)
    // This is the same insert an older writer makes: it does not know or update archived_at.
    db.db
      .prepare(
        "INSERT INTO dispatch_contexts (id, run_id, task_id, status) VALUES (?, ?, ?, 'pending')"
      )
      .run('older-writer-dispatch', run.id, task.id)
    expect(db.getRun(run.id)?.archived_at).toBeNull()
    expect(runIds()).toContain(run.id)
  })
})
