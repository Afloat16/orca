import type Database from '../../../../sqlite/sync-database'
import { potentiallyLiveRemoteAttachmentSql } from '../federation/remote-attachment-liveness'

type Activity = {
  table: string
  id: string
  owner: 'run_id' | 'dispatch_id'
  columns: string[]
  active: (row: string) => string
}

// These are durable activity facts, not unfinished Task plans or historical mail. Keep archive's
// refusal and automatic reappearance on the same predicates, including legacy/paired writers.
const ACTIVITIES: readonly Activity[] = [
  {
    table: 'dispatch_contexts',
    id: 'id',
    owner: 'run_id',
    columns: ['status'],
    active: (r) => `${r}.status IN ('pending', 'dispatched')`
  },
  {
    table: 'worker_dispatches',
    id: 'dispatch_id',
    owner: 'dispatch_id',
    columns: ['state'],
    active: (r) => potentiallyLiveRemoteAttachmentSql(`${r}.state`)
  },
  {
    table: 'remote_placements',
    id: 'task_id',
    owner: 'run_id',
    columns: ['state'],
    active: (r) => `${r}.state = 'reserved'`
  },
  {
    table: 'remote_dispatches',
    id: 'dispatch_id',
    owner: 'run_id',
    columns: ['status', 'worker_state', 'stop_owed'],
    active: (r) =>
      `${r}.status IN ('pending', 'dispatched') OR ${potentiallyLiveRemoteAttachmentSql(`${r}.worker_state`)} OR ${r}.stop_owed = 1`
  },
  {
    table: 'question_threads',
    id: 'message_id',
    owner: 'run_id',
    columns: ['status'],
    active: (r) => `${r}.status = 'pending'`
  },
  {
    table: 'decision_gates',
    id: 'id',
    owner: 'run_id',
    columns: ['status'],
    active: (r) => `${r}.status = 'pending'`
  },
  {
    table: 'remote_owned_questions',
    id: 'message_id',
    owner: 'run_id',
    columns: ['ended'],
    active: (r) => `${r}.ended IS NULL`
  },
  {
    table: 'remote_questions',
    id: 'message_id',
    owner: 'dispatch_id',
    columns: ['status'],
    active: (r) => `${r}.status = 'pending'`
  }
]

function ownerRun(activity: Activity, row: string): string {
  return activity.owner === 'run_id'
    ? `${row}.run_id`
    : `(SELECT run_id FROM dispatch_contexts WHERE id = ${row}.dispatch_id)`
}

const BLOCKERS = ACTIVITIES.map((activity) => ({
  kind: activity.table,
  sql: `SELECT a.${activity.id} AS id FROM ${activity.table} a
    WHERE ${activity.owner === 'run_id' ? 'a.run_id = ?' : 'a.dispatch_id IN (SELECT id FROM dispatch_contexts WHERE run_id = ?)'}
      AND (${activity.active('a')}) LIMIT 1`
}))

export function findRunArchiveBlocker(
  db: Database.Database,
  runId: string
): { kind: string; id: string } | undefined {
  for (const { kind, sql } of BLOCKERS) {
    const row = db.prepare(sql).get(runId)
    if (row && typeof row.id === 'string') {
      return { kind, id: row.id }
    }
  }
  return undefined
}

/** Database triggers cover independent legacy/paired writers and older clients sharing the file.
 * Only entering an active state (or moving active work to another Run) restores visibility; ordinary
 * reports, historical terminal rows and still-pending Task plans leave the archive alone. */
export function installRunArchiveTriggers(db: Database.Database): void {
  for (const activity of ACTIVITIES) {
    const update = `UPDATE runs SET archived_at = NULL
      WHERE id = ${ownerRun(activity, 'NEW')} AND archived_at IS NOT NULL;`
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS run_archive_${activity.table}_insert
      AFTER INSERT ON ${activity.table} WHEN (${activity.active('NEW')})
      BEGIN ${update} END;
      CREATE TRIGGER IF NOT EXISTS run_archive_${activity.table}_update
      AFTER UPDATE OF ${[activity.owner, ...activity.columns].join(', ')} ON ${activity.table}
      WHEN (${activity.active('NEW')}) AND
        (OLD.${activity.owner} IS NOT NEW.${activity.owner} OR NOT COALESCE((${activity.active('OLD')}), 0))
      BEGIN ${update} END;
    `)
  }
}
