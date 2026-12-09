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
  await writeFile(join(origin, 'object.txt'), 'object read A\n')
  await writeFile(join(origin, 'committed-deleted.txt'), 'committed before\n')
  await mkdir(join(origin, 'became-file'))
  await writeFile(join(origin, 'became-file', 'child.txt'), 'directory baseline\n')
  await writeFile(join(origin, 'became-directory'), 'file baseline\n')
  await git(origin, ['add', '.'])
  await commit(origin, 'A')
  await git(parent, ['init', '-q'])
  await git(parent, ['-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', origin, 'vendor'])
  await commit(parent, 'record A')
  await writeFile(join(child, 'range.txt'), 'range B\n')
  await writeFile(join(child, 'object.txt'), 'object read B\n')
  await rm(join(child, 'committed-deleted.txt'))
  await writeFile(join(child, 'committed-added.txt'), 'committed new\n')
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


  const missingOid = '1111111111111111111111111111111111111111'
  let missingCommitError: unknown
  try { await git(child, ['cat-file', '-e', `${missingOid}^{commit}`]) } catch (error) { missingCommitError = error }
  assert.equal(String((missingCommitError as { code?: unknown } | undefined)?.code), '128')
  receipts.missingCommit = { oid: missingOid, code: '128' }
  await git(parent, ['update-index', '--cacheinfo', `160000,${missingOid},vendor`])
  try {
    assert.match((await git(parent, ['ls-files', '-s', '--', 'vendor'])).stdout, new RegExp(`^160000 ${missingOid} 0\\tvendor\\n$`))
    await record('an unknown recorded base commit reports an error', async () => {
      const outcome = await captureDiff('range.txt', false)
      receipts.unknownBase = outcome
      assert.deepEqual(outcome, { kind: 'error', name: 'Error', message: 'Git could not read range.txt at 1111111.' })
    })
    await record('an unknown staged target commit reports an error', async () => {
      const outcome = await captureDiff('range.txt', true)
      receipts.unknownTarget = outcome
      assert.deepEqual(outcome, { kind: 'error', name: 'Error', message: 'Git could not read range.txt at 1111111.' })
    })
  } finally {
    await git(parent, ['update-index', '--cacheinfo', `160000,${toOid},vendor`])
  }

  const objectGitDir = (await git(child, ['rev-parse', '--absolute-git-dir'])).stdout.trim()
  assert.equal(objectGitDir.startsWith(root + '/'), true)
  const objectOids = {
    left: (await git(child, ['rev-parse', `${fromOid}:object.txt`])).stdout.trim(),
    right: (await git(child, ['rev-parse', `${toOid}:object.txt`])).stdout.trim()
  }
  assert.notEqual(objectOids.left, objectOids.right)
  async function withMissingObject(oid: string, action: () => Promise<void>) {
    const objectPath = join(objectGitDir, 'objects', oid.slice(0, 2), oid.slice(2))
    const bytes = await readFile(objectPath)
    await rm(objectPath)
    try {
      let failure: unknown
      try { await git(child, ['cat-file', '-e', oid]) } catch (error) { failure = error }
      assert.equal(String((failure as { code?: unknown } | undefined)?.code), '1')
      receipts[`missingObject:${oid}`] = { code: '1' }
      await action()
    } finally {
      await writeFile(objectPath, bytes)
    }
  }
  await git(parent, ['update-index', '--cacheinfo', `160000,${fromOid},vendor`])
  try {
    await withMissingObject(objectOids.left, async () => {
      const tree = (await git(child, ['ls-tree', fromOid, '--', 'object.txt'])).stdout
      assert.match(tree, new RegExp(`^100644 blob ${objectOids.left}\\tobject.txt\\n$`))
      receipts.baseBlobTree = tree
      await record('a missing base blob reports an error', async () => {
        const outcome = await captureDiff('object.txt', false)
        receipts.missingBaseBlob = outcome
        assert.deepEqual(outcome, { kind: 'error', name: 'Error', message: `Git could not read object.txt at ${fromOid.slice(0, 7)}.` })
      })
    })
  } finally {
    await git(parent, ['update-index', '--cacheinfo', `160000,${toOid},vendor`])
  }
  await withMissingObject(objectOids.right, async () => {
    const tree = (await git(child, ['ls-tree', toOid, '--', 'object.txt'])).stdout
    assert.match(tree, new RegExp(`^100644 blob ${objectOids.right}\\tobject.txt\\n$`))
    receipts.targetBlobTree = tree
    await record('a missing staged target blob reports an error', async () => {
      const outcome = await captureDiff('object.txt', true)
      receipts.missingTargetBlob = outcome
      assert.deepEqual(outcome, { kind: 'error', name: 'Error', message: `Git could not read object.txt at ${toOid.slice(0, 7)}.` })
    })
  })
  await record('restored Git objects can be read again', async () => {
    const outcome = await captureDiff('object.txt', true)
    receipts.restoredObjects = outcome
    assert.deepEqual(outcome, { kind: 'result', result: { kind: 'text', originalContent: 'object read A\n', modifiedContent: 'object read B\n' } })
  })
  await record('confirmed absent committed paths remain valid empty sides', async () => {
    const added = await captureDiff('committed-added.txt', true)
    const deleted = await captureDiff('committed-deleted.txt', true)
    receipts.committedAbsence = { added, deleted }
    assert.deepEqual(added, { kind: 'result', result: { kind: 'text', originalContent: '', modifiedContent: 'committed new\n' } })
    assert.deepEqual(deleted, { kind: 'result', result: { kind: 'text', originalContent: 'committed before\n', modifiedContent: '' } })
  })

  console.log(JSON.stringify({ profileIsolated: true, reports, receipts }, null, 2))
  const expectedFailures = process.env.SUBMODULE_READ_MODE === 'before'
    ? [
        'an unknown recorded base commit reports an error',
        'an unknown staged target commit reports an error',
        'a missing base blob reports an error',
        'a missing staged target blob reports an error'
      ]
    : []
  assert.deepEqual(reports.filter(report => !report.passed).map(report => report.name), expectedFailures)
  assert.equal(reports.length, 16)
  assert.deepEqual(receipts.readDenied, { exists: true, code: 'EACCES' })
  if (process.env.SUBMODULE_READ_MODE === 'before') {
    for (const report of reports.filter(report => !report.passed)) assert.equal(report.code, 'ERR_ASSERTION')
    assert.deepEqual(receipts.unknownBase, { kind: 'result', result: { kind: 'text', originalContent: '', modifiedContent: 'readable again\n' } })
    assert.deepEqual(receipts.unknownTarget, { kind: 'result', result: { kind: 'text', originalContent: 'range A\n', modifiedContent: '' } })
    assert.deepEqual(receipts.missingBaseBlob, { kind: 'result', result: { kind: 'text', originalContent: '', modifiedContent: 'object read B\n' } })
    assert.deepEqual(receipts.missingTargetBlob, { kind: 'result', result: { kind: 'text', originalContent: 'object read A\n', modifiedContent: '' } })
  }
})
