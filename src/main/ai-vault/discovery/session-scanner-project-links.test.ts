import { mkdir, mkdtemp, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { discoverFiles } from './session-scanner-discovery'
import { discoverInScopeCwdBucketFiles } from '../scope/session-scanner-scope-inventory'
import { CLAUDE_CWD_BUCKET_LAYOUT } from '../scope/session-cwd-bucket-layouts'
import { writeJsonlFile } from '../scanner-fixtures/session-scanner-test-fixtures'
import { isClaudeProjectBucketDirectory } from '../scanners/claude/claude-project-dir-encoding'

it('discovers linked Claude project buckets once in both global and workspace scans', async () => {
  const root = await mkdtemp(join(tmpdir(), 'orca-claude-project-links-'))
  try {
    const projects = join(root, 'projects')
    const store = join(root, 'store')
    await mkdir(projects)
    await writeJsonlFile(join(store, 'session.jsonl'), [
      {
        type: 'user',
        sessionId: 'linked-session',
        timestamp: '2026-05-01T10:00:00.000Z',
        cwd: '/Users/ada/repo',
        message: { role: 'user', content: 'linked history' }
      }
    ])
    const link = join(projects, '-Users-ada-repo')
    const linkType = process.platform === 'win32' ? 'junction' : 'dir'
    await symlink(store, link, linkType)
    await symlink(store, join(projects, '-Users-ada-repo-alias'), linkType)
    await writeJsonlFile(join(store, 'nested', 'other.jsonl'), [{}])
    await symlink(join(store, 'nested'), join(store, 'nested-alias'), linkType)

    const discovery = await discoverFiles({
      rootDir: projects,
      agent: 'claude',
      limit: 10,
      extensions: ['.jsonl'],
      directoryPredicate: isClaudeProjectBucketDirectory,
      issues: []
    })
    expect(discovery.files.map((file) => file.path)).toEqual([join(link, 'session.jsonl')])

    const scoped = await discoverInScopeCwdBucketFiles(CLAUDE_CWD_BUCKET_LAYOUT, {
      rootDirs: [projects],
      scopePaths: ['/Users/ada/repo'],
      scopeOnly: true,
      limit: 10,
      excludedFilePaths: new Set(),
      issues: []
    })
    expect(scoped.map((file) => file.path)).toEqual([join(link, 'session.jsonl')])
  } finally {
    await rm(root, { recursive: true, force: true })
  }
})
