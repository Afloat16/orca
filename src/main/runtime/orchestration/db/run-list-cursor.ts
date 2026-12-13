import { OrchestrationError } from '../orchestration-error'
import type { RunRow } from './orchestration-records'
import type { RunListCursor } from './run-list-page'

export function encodeRunListCursor(run: RunRow, includeArchived = false): string {
  const cursor: RunListCursor = { createdAt: run.created_at, id: run.id, includeArchived }
  return Buffer.from(JSON.stringify(cursor)).toString('base64url')
}

export function decodeRunListCursor(value: string, includeArchived = false): RunListCursor {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(value, 'base64url').toString('utf8'))
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !('createdAt' in parsed) ||
      typeof parsed.createdAt !== 'string' ||
      !('id' in parsed) ||
      typeof parsed.id !== 'string' ||
      ('includeArchived' in parsed && typeof parsed.includeArchived !== 'boolean') ||
      (('includeArchived' in parsed && parsed.includeArchived) || false) !== includeArchived
    ) {
      throw new Error('invalid cursor shape')
    }
    return { createdAt: parsed.createdAt, id: parsed.id, includeArchived }
  } catch {
    throw new OrchestrationError(
      'cursor_invalid',
      'The Run list cursor is invalid or belongs to a different --include-archived selection.'
    )
  }
}
