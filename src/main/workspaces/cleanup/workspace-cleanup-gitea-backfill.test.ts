import { execFileSync } from 'node:child_process'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { hostWorktreeTarget } from '../../../shared/worktree/host-qualified-identity'
import { composeWorktreeId, worktreeIdentityKey } from '../../../shared/worktree/id'
import { Store } from '../../persistence/loading-store/store'
import { closeTestStores, createSqliteTestStore } from '../../persistence/persistence-test-harness'
import { OrcaRuntimeService } from '../../runtime/orca-runtime'
import { installRealWorkerThreadChildProcesses } from '../../worker-thread-child-process/worker-thread-child-process-real.test-fixtures'
import { readWorkspaceCleanupGiteaReviews } from './workspace-cleanup-gitea-backfill'

const { requestGitea } = vi.hoisted(() => ({
  requestGitea: vi.fn<(baseUrl: string, path: string) => Promise<unknown>>()
}))
vi.mock('../../gitea/api-request', () => ({ requestJsonAtBase: requestGitea }))

installRealWorkerThreadChildProcesses()
const roots: string[] = []

afterEach(async () => {
  vi.useRealTimers()
  requestGitea.mockReset()
  await closeTestStores()
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }))
})

function setup(numbers: number[]) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'orca-gitea-backfill-')))
  roots.push(root)
  const repoPath = join(root, 'repo')
  execFileSync('git', ['init', '-b', 'main', repoPath])
  execFileSync('git', ['remote', 'add', 'origin', 'https://codeberg.org/cleanup/example.git'], {
    cwd: repoPath
  })
  const store = createSqliteTestStore(Store, { dataFile: join(root, 'profile', 'data.json') })
  const repo = { id: 'forge', path: repoPath, displayName: 'Forgejo', badgeColor: '', addedAt: 0 }
  store.addRepo(repo)
  const worktreeIds = numbers.map((number, index) => {
    const id = composeWorktreeId(repo.id, join(root, `checkout-${String(index).padStart(2, '0')}`))
    store.setWorktreeMeta(hostWorktreeTarget({ id, hostId: 'local' }), { linkedGiteaPR: number })
    return id
  })
  const runtime = new OrcaRuntimeService(store)
  let unavailable = false
  let readDelay: (() => Promise<void>) | undefined
  requestGitea.mockImplementation(async (baseUrl, path) => {
    if (unavailable || baseUrl !== 'https://codeberg.org/api/v1') {
      throw new Error('provider unavailable')
    }
    const match = /^\/repos\/cleanup\/example\/pulls\/(\d+)$/.exec(path)
    if (match) {
      const number = Number(match[1])
      await readDelay?.()
      return {
        number,
        title: 'Completed work',
        state: 'closed',
        merged: true,
        html_url: `https://codeberg.org/cleanup/example/pulls/${number}`,
        head: { sha: 'a'.repeat(40), ref: `feature-${number}` },
        updated_at: '2026-12-01T00:00:00.000Z'
      }
    }
    if (path === `/repos/cleanup/example/commits/${'a'.repeat(40)}/status`) {
      return { statuses: [] }
    }
    throw new Error(`Unexpected provider resource: ${path}`)
  })
  return {
    store,
    runtime,
    worktreeIds,
    failProvider: () => (unavailable = true),
    delayReads: (delay: () => Promise<void>) => (readDelay = delay)
  }
}

it('collects fresh evidence for every explicitly selected workspace beyond the scan batch', async () => {
  const fixture = setup(Array.from({ length: 18 }, (_, index) => 100 + index))
  const reviews = await readWorkspaceCleanupGiteaReviews(fixture)
  expect(
    fixture.worktreeIds.map((id) => reviews.get(worktreeIdentityKey(id))?.review.number)
  ).toEqual([
    100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110, 111, 112, 113, 114, 115, 116, 117
  ])
})

it('shares one pass-owned review between linked workspaces without accepting stale fallback', async () => {
  const fixture = setup([99, 99])
  const reviews = await readWorkspaceCleanupGiteaReviews(fixture)
  expect(
    fixture.worktreeIds.map((id) => reviews.get(worktreeIdentityKey(id))?.review.state)
  ).toEqual(['merged', 'merged'])
  fixture.failProvider()
  expect((await readWorkspaceCleanupGiteaReviews(fixture)).size).toBe(0)
})

it('reaches the timed-out tail on the next selected rotating pass', async () => {
  const fixture = setup(Array.from({ length: 18 }, (_, index) => 100 + index))
  await readWorkspaceCleanupGiteaReviews({ ...fixture, rotate: false })
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const pairs = Array.from({ length: 18 }, () => Promise.withResolvers<void>())
  let started = 0
  fixture.delayReads(async () => {
    if (++started % 2 === 0) {
      pairs[started / 2 - 1]!.resolve()
    }
    // ast-grep-ignore: test-no-real-time-wait -- vi.useFakeTimers drives provider completion in controlled time
    await new Promise((resolve) => setTimeout(resolve, 1200))
  })
  const runPass = async (pairOffset: number) => {
    const pending = readWorkspaceCleanupGiteaReviews({ ...fixture, rotate: true })
    for (let pair = pairOffset; pair < pairOffset + 8; pair++) {
      await pairs[pair]!.promise
      await vi.advanceTimersByTimeAsync(1200)
    }
    await pairs[pairOffset + 8]!.promise
    await vi.advanceTimersByTimeAsync(400)
    const reviews = await pending
    await vi.advanceTimersByTimeAsync(800)
    return reviews
  }
  const first = await runPass(0)
  expect(first.has(worktreeIdentityKey(fixture.worktreeIds[16]!))).toBe(false)
  expect(first.has(worktreeIdentityKey(fixture.worktreeIds[17]!))).toBe(false)
  const second = await runPass(9)
  expect(second.get(worktreeIdentityKey(fixture.worktreeIds[16]!))?.review.number).toBe(116)
  expect(second.get(worktreeIdentityKey(fixture.worktreeIds[17]!))?.review.number).toBe(117)
  expect(first.has(worktreeIdentityKey(fixture.worktreeIds[16]!))).toBe(false)
  expect(first.has(worktreeIdentityKey(fixture.worktreeIds[17]!))).toBe(false)
})
