import { mkdtemp, mkdir, rename, rm, stat, utimes } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { writeOpenCodeUsageDatabase } from './opencode-usage-sqlite-fixture'
import { scanOpenCodeUsageDatabases } from './scanner'

it('rereads an atomically replaced database that retains its size and modification time', async () => {
  const root = await mkdtemp(join(tmpdir(), 'orca-usage-replacement-'))
  const worktreePath = join(root, 'worktree')
  const dbPath = join(root, 'data', 'opencode.db')
  const replacement = join(root, 'replacement.db')
  const worktrees = [
    { repoId: 'repo', worktreeId: 'worktree', path: worktreePath, displayName: 'worktree' }
  ]
  const write = (path: string, tokensInput: number) =>
    writeOpenCodeUsageDatabase(path, {
      generation: 'v2-only',
      v2Sessions: [{ id: 'session', directory: worktreePath, tokensInput }]
    })
  try {
    await mkdir(worktreePath)
    vi.stubEnv('OPENCODE_DB', dbPath)
    write(dbPath, 10)
    await utimes(dbPath, 1_700_000_000, 1_700_000_000)
    const first = await scanOpenCodeUsageDatabases(worktrees, [])
    expect(first.sessions.map((session) => session.totalInputTokens)).toEqual([10])
    const before = await stat(dbPath)

    write(replacement, 70)
    await utimes(replacement, before.atime, before.mtime)
    await rename(replacement, dbPath)
    const after = await stat(dbPath)
    expect([after.size, after.mtimeMs]).toEqual([before.size, before.mtimeMs])

    const next = await scanOpenCodeUsageDatabases(worktrees, first.processedDatabases)
    expect(next.sessions.map((session) => session.totalInputTokens)).toEqual([70])
    expect(next.dailyAggregates.map((row) => row.inputTokens)).toEqual([70])
  } finally {
    vi.unstubAllEnvs()
    await rm(root, { recursive: true, force: true })
  }
})
