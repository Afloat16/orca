import type { PersistedOpenFile, WorkspaceSessionState } from './workspace-session-state-types'
import { ownedEditorFileId } from './workspace-session-pane-ownership'

function draftFileId(file: PersistedOpenFile): string {
  return ownedEditorFileId(file.filePath, file.worktreeId, file.runtimeEnvironmentId)
}

/** Preserve base-only drafts because no other channel can recover them. */
export function keepUnsavedDrafts(next: WorkspaceSessionState, base: WorkspaceSessionState): void {
  for (const [key, baseFiles] of Object.entries(base.openFilesByWorktree ?? {})) {
    const files = next.openFilesByWorktree?.[key] ?? []
    if (files === baseFiles) {
      continue
    }
    const drafts = new Map(
      baseFiles
        .filter((file) => file.dirtyDraftContent !== undefined)
        .map((f) => [draftFileId(f), f])
    )
    if (drafts.size === 0) {
      continue
    }
    // A host entry with its own draft wins; only the same file owner can supply a missing draft.
    const held = new Set(files.map(draftFileId))
    const merged = [
      ...files.map(
        (file) => (file.dirtyDraftContent === undefined && drafts.get(draftFileId(file))) || file
      ),
      ...[...drafts.values()].filter((file) => !held.has(draftFileId(file)))
    ]
    next.openFilesByWorktree = { ...next.openFilesByWorktree, [key]: merged }
  }
}
