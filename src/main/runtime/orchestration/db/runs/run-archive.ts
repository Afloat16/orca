import { OrchestrationError } from '../../orchestration-error'
import { runLifecycleWriteTransaction } from '../lifecycle-write-transaction-runner'
import type { OrchestrationDb } from '../orchestration-db'
import { exposeRunTimestamps } from '../utc-timestamp'
import { findRunArchiveBlocker } from './run-archive-activity'

/** Visibility only: never changes the Run's consumer, Tasks, mail, worker output or history. */
export function setRunArchived(
  db: OrchestrationDb,
  runId: string,
  consumerGeneration: number,
  archived: boolean
) {
  const result = runLifecycleWriteTransaction(db.db, 'run_archive', () => {
    const run = db.requireCurrentConsumer(runId, consumerGeneration)
    const blocker = archived ? findRunArchiveBlocker(db.db, runId) : undefined
    if (blocker) {
      throw new OrchestrationError(
        'run_has_active_work',
        `Run ${runId} still has active work or an unresolved decision (${blocker.kind}: ${blocker.id}); settle it before archiving. No effects were applied.`,
        { effectsApplied: false, runId, blocker }
      )
    }
    const changed = Boolean(run.archived_at) !== archived
    if (changed) {
      db.db
        .prepare(`UPDATE runs SET archived_at = ${archived ? "datetime('now')" : 'NULL'},
        updated_at = datetime('now') WHERE id = ?`)
        .run(runId)
    }
    return {
      run: exposeRunTimestamps(db.requireCurrentConsumer(runId, consumerGeneration)),
      changed
    }
  })
  if (result.changed) {
    db.crewChanges.notify()
  }
  return result
}
