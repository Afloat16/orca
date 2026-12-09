import assert from 'node:assert/strict'
import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, it } from 'vitest'
import { removeTree } from '../../../../shared/file-write/windows-transient-lock-removal'
import { installRealWorkerThreadChildProcesses } from '../../../worker-thread-child-process/worker-thread-child-process-real.test-fixtures'
import { gitExecFileAsync } from '../../command-runner/git-exec-file'
import { getDiff } from '../diffs/file-diff'

installRealWorkerThreadChildProcesses()

let root: string | undefined
const git = (cwd: string, args: string[]) => gitExecFileAsync(args, { cwd })
const commit = (cwd: string, message: string) => git(cwd, [
  '-c', 'user.name=Submodule Fixture',
  '-c', 'user.email=fixture@example.invalid',
  '-c', 'commit.gpgsign=false',
  '-c', 'core.hooksPath=.git/hooks',
  'commit', '-qm', message
])

afterEach(async () => {
  if (root) await removeTree(root)
})

it('exercises actual moved-submodule read failures and file-state controls', async () => {
  assert.equal(process.platform, 'linux', 'This isolated file-mode proof targets the Linux runner')
  assert.notEqual(process.getuid?.(), 0, 'The fixture must use the ordinary runner account')
  root = await mkdtemp(join(tmpdir(), 'orca-submodule-read-proof-'))
  const origin = join(root, 'origin')
  const parent = join(root, 'parent')
  const child = join(parent, 'vendor')
  await mkdir(origin)
  await mkdir(parent)
  await git(origin, ['init', '-q'])
  await writeFile(join(origin, 'range.txt'), 'range A\n')
  await writeFile(join(origin, 'deleted.txt'), 'delete baseline\n')
  await writeFile(join(origin, 'empty.txt'), 'empty baseline\n')
  await git(origin, ['add', '.'])
  await commit(origin, 'A')
  await git(parent, ['init', '-q'])
  await git(parent, ['-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', origin, 'vendor'])
  await commit(parent, 'record A')
  await writeFile(join(child, 'range.txt'), 'range B\n')
  await git(child, ['add', '.'])
  await commit(child, 'B')

  const reports: { name: string; passed: boolean; code?: string; actual?: unknown; expected?: unknown; error?: string }[] = []
  const receipts: Record<string, unknown> = {}
  async function record(name: string, action: () => Promise<void>) {
    try {
      await action()
      reports.push({ name, passed: true })
    } catch (error) {
      const detail = error as { code?: string; actual?: unknown; expected?: unknown }
      reports.push({ name, passed: false, code: detail.code, actual: detail.actual, expected: detail.expected, error: error instanceof Error ? error.message : String(error) })
    }
  }
  const text = (result: Awaited<ReturnType<typeof getDiff>>) => ({ kind: result.kind, originalContent: result.originalContent, modifiedContent: result.modifiedContent })

  await record('readable working edits remain visible', async () => {
    await writeFile(join(child, 'range.txt'), 'range local edit\n')
    const result = await getDiff(parent, 'vendor/range.txt', false)
    receipts.readable = result
    assert.deepEqual(text(result), { kind: 'text', originalContent: 'range A\n', modifiedContent: 'range local edit\n' })
  })
  await record('unreadable working file reports an error', async () => {
    const file = join(child, 'range.txt')
    await chmod(file, 0)
    try {
      assert.equal((await stat(file)).isFile(), true)
      let readError: unknown
      try { await readFile(file) } catch (error) { readError = error }
      assert.equal((readError as NodeJS.ErrnoException | undefined)?.code, 'EACCES')
      receipts.readDenied = { exists: true, code: (readError as NodeJS.ErrnoException).code }
      let outcome: unknown
      try {
        outcome = { kind: 'result', result: text(await getDiff(parent, 'vendor/range.txt', false)) }
      } catch (error) {
        outcome = { kind: 'error', name: error instanceof Error ? error.name : typeof error, message: error instanceof Error ? error.message : String(error) }
      }
      receipts.unreadable = outcome
      assert.deepEqual(outcome, { kind: 'error', name: 'Error', message: 'Git could not read range.txt for comparison.' })
    } finally {
      await chmod(file, 0o644)
    }
  })
  await record('restored working file can be read again', async () => {
    await writeFile(join(child, 'range.txt'), 'readable again\n')
    const result = await getDiff(parent, 'vendor/range.txt', false)
    receipts.recovered = result
    assert.deepEqual(text(result), { kind: 'text', originalContent: 'range A\n', modifiedContent: 'readable again\n' })
  })
  await record('a missing working file remains a deletion', async () => {
    await rm(join(child, 'deleted.txt'))
    const result = await getDiff(parent, 'vendor/deleted.txt', false)
    receipts.deleted = result
    assert.deepEqual(text(result), { kind: 'text', originalContent: 'delete baseline\n', modifiedContent: '' })
  })
  await record('a genuinely empty working file remains an empty text diff', async () => {
    await writeFile(join(child, 'empty.txt'), '')
    const result = await getDiff(parent, 'vendor/empty.txt', false)
    receipts.empty = result
    assert.deepEqual(text(result), { kind: 'text', originalContent: 'empty baseline\n', modifiedContent: '' })
  })
  await record('a staged gitlink still reads its recorded commit', async () => {
    await git(parent, ['add', '--', 'vendor'])
    const file = join(child, 'range.txt')
    await chmod(file, 0)
    try {
      const result = await getDiff(parent, 'vendor/range.txt', true)
      receipts.staged = result
      assert.deepEqual(text(result), { kind: 'text', originalContent: 'range A\n', modifiedContent: 'range B\n' })
    } finally {
      await chmod(file, 0o644)
    }
  })

  console.log(JSON.stringify({ profileIsolated: true, reports, receipts }, null, 2))
  const expectedFailures = process.env.SUBMODULE_READ_MODE === 'before' ? ['unreadable working file reports an error'] : []
  assert.deepEqual(reports.filter(report => !report.passed).map(report => report.name), expectedFailures)
  assert.equal(reports.length, 6)
  assert.deepEqual(receipts.readDenied, { exists: true, code: 'EACCES' })
  if (expectedFailures.length) {
    assert.equal(reports.find(report => !report.passed)?.code, 'ERR_ASSERTION')
    assert.deepEqual(receipts.unreadable, { kind: 'result', result: { kind: 'text', originalContent: 'range A\n', modifiedContent: '' } })
  }
})
