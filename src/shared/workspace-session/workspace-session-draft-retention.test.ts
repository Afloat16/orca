import { expect, it } from 'vitest'
import { adoptStrandedHostPartitionSession } from './workspace-session-stranded-partition-adoption'
import type { PersistedOpenFile, WorkspaceSessionState } from './workspace-session-state-types'

const workspace = 'repo::/project'
const file: PersistedOpenFile = {
  filePath: '/project/notes.md',
  relativePath: 'notes.md',
  worktreeId: workspace,
  language: 'markdown'
}

function session(files: PersistedOpenFile[]): WorkspaceSessionState {
  return {
    activeRepoId: null,
    activeWorktreeId: null,
    activeTabId: null,
    tabsByWorktree: {},
    terminalLayoutsByTabId: {},
    openFilesByWorktree: { [workspace]: files }
  }
}

it('keeps unsaved drafts with their runtime owners when adopting a host session', () => {
  const base = session([
    { ...file, dirtyDraftContent: 'local draft', lastKnownDiskSignature: 'local baseline' },
    { ...file, runtimeEnvironmentId: 'remote-a', dirtyDraftContent: 'older remote draft' }
  ])
  const host = session([
    { ...file, runtimeEnvironmentId: 'remote-a', dirtyDraftContent: 'newer host draft' },
    { ...file, runtimeEnvironmentId: 'remote-b' }
  ])
  host.tabsByWorktree[workspace] = [
    {
      id: 'tab-1',
      ptyId: null,
      worktreeId: workspace,
      title: 'Terminal',
      customTitle: null,
      color: null,
      sortOrder: 0,
      createdAt: 1
    }
  ]

  const restored = adoptStrandedHostPartitionSession(base, host, {
    ownedSessionKeys: new Set([workspace])
  }).session

  expect(restored.openFilesByWorktree?.[workspace]).toEqual([
    { ...file, runtimeEnvironmentId: 'remote-a', dirtyDraftContent: 'newer host draft' },
    { ...file, runtimeEnvironmentId: 'remote-b' },
    { ...file, dirtyDraftContent: 'local draft', lastKnownDiskSignature: 'local baseline' }
  ])
})
