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
  await mkdir(join(origin, 'became-file'))
  await writeFile(join(origin, 'became-file', 'child.txt'), 'directory baseline\n')
  await writeFile(join(origin, 'became-directory'), 'file baseline\n')
  await git(origin, ['add', '.'])
  await commit(origin, 'A')
  await git(parent, ['init', '-q'])
  await git(parent, ['-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', origin, 'vendor'])
  await commit(parent, 'record A')
  await writeFile(join(child, 'range.txt'), 'range B\n')
  await rm(join(child, 'became-file'), { recursive: true })
  await writeFile(join(child, 'became-file'), 'directory became file\n')
  await rm(join(child, 'became-directory'))
  await mkdir(join(child, 'became-directory'))
  await writeFile(join(child, 'became-directory', 'child.txt'), 'file became directory\n')
  await git(child, ['add', '.'])
  await commit(child, 'B')

  const reports: { name: string; passed: boolean; code?: string; actual?: unknown; expected?: unknown; error?: string }[] = []
  const receipts: Record<string, unknown> = {}
  const fromOid = (await git(parent, ['rev-parse', 'HEAD:vendor'])).stdout.trim()
  const toOid = (await git(child, ['rev-parse', 'HEAD'])).stdout.trim()
  const leftTree = (await git(child, ['ls-tree', fromOid, '--', 'became-file', 'became-directory'])).stdout
  const rightTree = (await git(child, ['ls-tree', toOid, '--', 'became-file', 'became-directory'])).stdout
  assert.match(leftTree, /040000 tree [0-9a-f]+\tbecame-file\n/)
  assert.match(leftTree, /100644 blob [0-9a-f]+\tbecame-directory\n/)
  assert.match(rightTree, /100644 blob [0-9a-f]+\tbecame-file\n/)
  assert.match(rightTree, /040000 tree [0-9a-f]+\tbecame-directory\n/)
  receipts.typeChangeTrees = { leftTree, rightTree }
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

  async function captureDiff(path: string, staged: boolean) {
    try {
      return { kind: 'result', result: text(await getDiff(parent, `vendor/${path}`, staged)) }
    } catch (error) {
      return { kind: 'error', name: error instanceof Error ? error.name : typeof error, message: error instanceof Error ? error.message : String(error) }
    }
  }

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
      assert.deepEqual(outcome, { kind: 'error', name: 'Error', message: 'Unable to read submodule file for diff: range.txt' })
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
  await record('working directory-to-file remains an addition', async () => {
    const outcome = await captureDiff('became-file', false)
    receipts.workingDirectoryToFile = outcome
    assert.deepEqual(outcome, { kind: 'result', result: { kind: 'text', originalContent: '', modifiedContent: 'directory became file\n' } })
  })
  await record('working file-to-directory remains a deletion', async () => {
    const outcome = await captureDiff('became-directory', false)
    receipts.workingFileToDirectory = outcome
    assert.deepEqual(outcome, { kind: 'result', result: { kind: 'text', originalContent: 'file baseline\n', modifiedContent: '' } })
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

  await record('staged directory-to-file remains an addition', async () => {
    const outcome = await captureDiff('became-file', true)
    receipts.stagedDirectoryToFile = outcome
    assert.deepEqual(outcome, { kind: 'result', result: { kind: 'text', originalContent: '', modifiedContent: 'directory became file\n' } })
  })
  await record('staged file-to-directory remains a deletion', async () => {
    const outcome = await captureDiff('became-directory', true)
    receipts.stagedFileToDirectory = outcome
    assert.deepEqual(outcome, { kind: 'result', result: { kind: 'text', originalContent: 'file baseline\n', modifiedContent: '' } })
  })

  console.log(JSON.stringify({ profileIsolated: true, reports, receipts }, null, 2))
  const expectedFailures = process.env.SUBMODULE_READ_MODE === 'initial'
    ? ['unreadable working file reports an error']
    : process.env.SUBMODULE_READ_MODE === 'current'
      ? ['working directory-to-file remains an addition', 'staged directory-to-file remains an addition', 'staged file-to-directory remains a deletion']
      : []
  assert.deepEqual(reports.filter(report => !report.passed).map(report => report.name), expectedFailures)
  assert.equal(reports.length, 10)
  assert.deepEqual(receipts.readDenied, { exists: true, code: 'EACCES' })
  if (process.env.SUBMODULE_READ_MODE === 'initial') {
    assert.equal(reports.find(report => !report.passed)?.code, 'ERR_ASSERTION')
    assert.deepEqual(receipts.unreadable, { kind: 'result', result: { kind: 'text', originalContent: 'range A\n', modifiedContent: '' } })
  }
  if (process.env.SUBMODULE_READ_MODE === 'current') {
    for (const report of reports.filter(report => !report.passed)) assert.equal(report.code, 'ERR_ASSERTION')
    for (const key of ['workingDirectoryToFile', 'stagedDirectoryToFile']) {
      assert.deepEqual(receipts[key], { kind: 'error', name: 'Error', message: 'Unable to read submodule file for diff: became-file' })
    }
    assert.deepEqual(receipts.stagedFileToDirectory, { kind: 'error', name: 'Error', message: 'Unable to read submodule file for diff: became-directory' })
  }
})
