import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { UsageWorktreeHistory } from './usage-worktree-history'
import { readUsageWorktreeCatalog } from './usage-worktree-metadata'

it('persists remembered worktrees on a later flush after a temporary write failure', async () => {
  const root = await mkdtemp(join(tmpdir(), 'orca-history-retry-'))
  const directory = join(root, 'state')
  const file = join(directory, 'history.json')
  const worktreePath = join(root, 'removed-worktree')
  const worktreeId = `repo::${worktreePath}`
  const metadata: Record<string, { displayName: string }> = {}
  let onWrite = (_write: { worktreeId: string }): void => {}
  const store = {
    getRepos: () => [
      { id: 'repo', path: join(root, 'repo'), displayName: 'repo', badgeColor: '#000', addedAt: 1 }
    ],
    getAllWorktreeMeta: () => metadata,
    onWorktreeMetaWritten: (listener: typeof onWrite) => {
      onWrite = listener
      return () => {}
    }
  }
  const history = new UsageWorktreeHistory(store, file)
  try {
    await history.whenLoaded()
    // A normal file temporarily occupies the parent directory: real writes fail with ENOTDIR.
    await writeFile(directory, 'temporary obstruction')
    metadata[worktreeId] = { displayName: 'remembered work' }
    onWrite({ worktreeId })
    await history.flush()
    expect(await readFile(directory, 'utf8')).toBe('temporary obstruction')

    delete metadata[worktreeId]
    await rm(directory)
    history.dispose()
    await history.flush()
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({
      schemaVersion: 1,
      worktrees: [[worktreeId, 'remembered work']]
    })

    const restarted = new UsageWorktreeHistory(store, file)
    try {
      const catalog = await readUsageWorktreeCatalog(restarted)
      expect(new Map(catalog.worktreesByRepo).get('repo')).toContainEqual({
        worktreeId,
        path: worktreePath,
        displayName: 'remembered work'
      })
    } finally {
      restarted.dispose()
    }
  } finally {
    history.dispose()
    await rm(root, { recursive: true, force: true })
  }
})
