import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { removeTree } from '../../../../shared/file-write/windows-transient-lock-removal'
import { wslDistroForCommand } from '../../../../shared/file-access/wsl-paths'
import { installRealWorkerThreadChildProcesses } from '../../../worker-thread-child-process/worker-thread-child-process-real.test-fixtures'
import * as gitRunner from '../../command-runner/git-exec-file'
import { withGitCatFileBatchPoolSuspended } from '../diffs/git-cat-file-batch-pool'
import { readBlameIgnoreRevisionsIdentity } from './git-blame-ignore-revisions'
import { getBlame } from './git-blame-read'

installRealWorkerThreadChildProcesses()

const execute = promisify(execFile)
const originalGit = gitRunner.gitExecFileAsync
const originalPlatform = process.platform
let root: string
let repo: string
let firstFormat: string
let secondFormat: string
let head: string
const git = (args: string[]) => execute('git', args, { cwd: repo, encoding: 'utf8' })

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'orca-blame-policy-review-'))
  repo = join(root, 'repo')
  await mkdir(repo)
  vi.stubEnv('GIT_CONFIG_GLOBAL', join(root, 'native-global'))
  vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1')
  await git(['init', '-q'])
  const commit = async (author: string, content: string) => {
    await writeFile(join(repo, 'code.js'), content)
    await git(['add', 'code.js'])
    await git([
      '-c',
      `user.name=${author}`,
      '-c',
      'user.email=fixture@example.invalid',
      '-c',
      'commit.gpgsign=false',
      '-c',
      'core.hooksPath=.git/hooks',
      'commit',
      '-qm',
      author
    ])
    return (await git(['rev-parse', 'HEAD'])).stdout.trim()
  }
  await commit('Original', 'const number=1;\nconst other=2;\n')
  firstFormat = await commit('Formatter One', 'const number = 1;\nconst other = 2;\n')
  secondFormat = await commit('Formatter Two', 'const number  =  1;\nconst other  =  2;\n')
  head = secondFormat
  await writeFile(join(repo, 'ignore-all'), `${firstFormat}\n${secondFormat}\n`)
  await writeFile(join(repo, 'ignore-first'), `${firstFormat}\n`)
  // Only wall-clock Date is advanced to make the existing two-second stamp safety
  // margin deterministic. Git and filesystem operations, mtimes and ctimes are real.
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(Date.now() + 30_000)
})

afterEach(async () => {
  Object.defineProperty(process, 'platform', { value: originalPlatform })
  vi.restoreAllMocks()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  if (root) await removeTree(root)
})

it('pins the empty policy across a real config enable/disable ABA during blame', async () => {
  expect(await readBlameIgnoreRevisionsIdentity(repo, {})).toBe('')
  let crossed = 0
  let actualBlame = ''
  vi.spyOn(gitRunner, 'gitExecFileAsync').mockImplementation(async (args, options) => {
    if (args[0] !== 'blame' || crossed) return originalGit(args, options)
    crossed++
    await git(['config', 'blame.ignoreRevsFile', 'ignore-all'])
    try {
      const result = await originalGit(args, options)
      actualBlame = result.stdout
      return result
    } finally {
      await git(['config', '--unset-all', 'blame.ignoreRevsFile'])
    }
  })
  const first = await getBlame(repo, 'code.js')
  const again = await getBlame(repo, 'code.js')
  console.info(
    'BLAME_REVIEW_OBSERVATION ' +
      JSON.stringify({
        case: 'empty-aba',
        first,
        again,
        crossed,
        actualAuthors: [...actualBlame.matchAll(/^author (.+)$/gm)].map((match) => match[1])
      })
  )
  expect(crossed).toBe(1)
  expect(first).toMatchObject({ kind: 'ready', commits: [{ author: 'Formatter Two' }] })
  expect(actualBlame).toContain('author Formatter Two\n')
  expect(again).toMatchObject({ kind: 'ready', commits: [{ author: 'Formatter Two' }] })
  if (first.kind !== 'ready') throw new Error('Expected committed blame')
  expect(first.headOid).toBe(head)
  expect(await getBlame(repo, 'code.js', {}, first.headOid)).toEqual({ kind: 'unchanged' })
})

it('does not cache attribution under a configured policy that changed and changed back', async () => {
  await git(['config', 'blame.ignoreRevsFile', 'ignore-all'])
  const identity = await readBlameIgnoreRevisionsIdentity(repo, {})
  expect(identity).toEqual(expect.any(String))
  expect(identity).not.toBe('')
  let crossed = 0
  let blameReads = 0
  vi.spyOn(gitRunner, 'gitExecFileAsync').mockImplementation(async (args, options) => {
    if (args[0] !== 'blame') return originalGit(args, options)
    blameReads++
    if (crossed) return originalGit(args, options)
    crossed++
    await git(['config', 'blame.ignoreRevsFile', 'ignore-first'])
    try {
      return await originalGit(args, options)
    } finally {
      await git(['config', 'blame.ignoreRevsFile', 'ignore-all'])
    }
  })
  const first = await getBlame(repo, 'code.js')
  expect(first).toMatchObject({ kind: 'ready', commits: [{ author: 'Formatter Two' }] })
  if (first.kind !== 'ready') throw new Error('Expected committed blame')
  const restored = await getBlame(repo, 'code.js', {}, first.headOid)
  console.info(
    'BLAME_REVIEW_OBSERVATION ' +
      JSON.stringify({
        case: 'configured-aba',
        first,
        restored,
        crossed,
        blameReads
      })
  )
  expect(restored).toMatchObject({ kind: 'ready', commits: [{ author: 'Original' }] })
  expect(first.headOid).toContain('+blame:')
  expect(blameReads).toBe(2)
  expect(crossed).toBe(1)
})

it('keeps stable configured attribution warm and supports the known-token fast path', async () => {
  await git(['config', 'blame.ignoreRevsFile', 'ignore-all'])
  let blameReads = 0
  vi.spyOn(gitRunner, 'gitExecFileAsync').mockImplementation((args, options) => {
    if (args[0] === 'blame') blameReads++
    return originalGit(args, options)
  })
  const first = await getBlame(repo, 'code.js')
  expect(first).toMatchObject({ kind: 'ready', commits: [{ author: 'Original' }] })
  if (first.kind !== 'ready') throw new Error('Expected committed blame')
  expect(first.headOid).toContain('+ignore:')
  expect(await getBlame(repo, 'code.js')).toEqual(first)
  expect(await getBlame(repo, 'code.js', {}, first.headOid)).toEqual({ kind: 'unchanged' })
  expect(blameReads).toBe(1)
})

it('preserves the real missing-global-ignore-file fallback', async () => {
  await git(['config', '--global', 'blame.ignoreRevsFile', 'missing-ignore-file'])
  const globalReads: (string | undefined)[] = []
  vi.spyOn(gitRunner, 'gitExecFileAsync').mockImplementation((args, options) => {
    if (args[0] === 'blame') globalReads.push(options.env?.GIT_CONFIG_GLOBAL)
    return originalGit(args, options)
  })
  expect(await getBlame(repo, 'code.js')).toMatchObject({
    kind: 'ready',
    commits: [{ author: 'Formatter Two' }]
  })
  expect(globalReads).toEqual([undefined, '/dev/null'])
})

it('reads the inferred UNC distro policy after drvfs root translation', async () => {
  const distroConfig = join(root, 'ubuntu-global')
  const ignoreFile = join(repo, 'ignore-all')
  await execute('git', ['config', '--file', distroConfig, 'blame.ignoreRevsFile', ignoreFile])
  const unc = '\\\\wsl.localhost\\Ubuntu\\mnt\\c\\fixture'
  const reads: { cwd: string; distro: string | null; args: string[] }[] = []
  // This is a transport-boundary simulation, not a claim to execute Windows/WSL.
  // Both native and distro config, blame and blob output come from real Git. Only
  // the known UNC/drive cwd mapping and rev-parse root namespace are adapted.
  const run = async (args: string[], options: Parameters<typeof originalGit>[1]) => {
    const distro = wslDistroForCommand(options.cwd, options.wslDistro)
    reads.push({ cwd: options.cwd, distro, args })
    const result = await execute('git', args, {
      cwd: repo,
      encoding: 'utf8',
      env: {
        ...process.env,
        ...options.env,
        GIT_CONFIG_GLOBAL: distro ? distroConfig : join(root, 'native-global')
      }
    })
    if (args[0] === 'rev-parse' && args.includes('--show-toplevel')) {
      const lines = result.stdout.trimEnd().split('\n')
      lines[3] = '/mnt/c/fixture'
      return { ...result, stdout: lines.join('\n') + '\n' }
    }
    return result
  }
  vi.spyOn(gitRunner, 'gitExecFileAsync').mockImplementation(run)
  vi.spyOn(gitRunner, 'gitExecFileAsyncBuffer').mockImplementation(async (args, options) => {
    const result = await run(args, options)
    return { stdout: Buffer.from(result.stdout), stderr: Buffer.from(result.stderr) }
  })
  await withGitCatFileBatchPoolSuspended(async () => {
    Object.defineProperty(process, 'platform', { value: 'win32' })
    const first = await getBlame(unc, 'code.js')
    expect(first).toMatchObject({ kind: 'ready', commits: [{ author: 'Original' }] })
    if (first.kind !== 'ready') throw new Error('Expected actual distro blame')
    await writeFile(ignoreFile, '# No ignored commits now.\n')
    const changed = await getBlame(unc, 'code.js', {}, first.headOid)
    console.info(
      'BLAME_REVIEW_OBSERVATION ' +
        JSON.stringify({
          case: 'inferred-distro',
          first,
          changed,
          policyReads: reads.filter((read) => read.args.includes('--get-all'))
        })
    )
    expect(changed).toMatchObject({ kind: 'ready', commits: [{ author: 'Formatter Two' }] })
    const policyReads = reads.filter((read) => read.args.includes('--get-all'))
    expect(policyReads.length).toBeGreaterThanOrEqual(2)
    expect(
      policyReads.every((read) => read.cwd === 'C:\\fixture' && read.distro === 'Ubuntu')
    ).toBe(true)
    // No configured files is still cacheable in the distro; do not disable all WSL caching.
    await execute('git', ['config', '--file', distroConfig, '--unset-all', 'blame.ignoreRevsFile'])
    const empty = await getBlame(unc, 'code.js')
    expect(empty).toMatchObject({ kind: 'ready', commits: [{ author: 'Formatter Two' }] })
    if (empty.kind !== 'ready') throw new Error('Expected empty distro policy')
    expect(empty.headOid).toBe(head)
    const count = reads.filter((read) => read.args[0] === 'blame').length
    expect(await getBlame(unc, 'code.js')).toEqual(empty)
    expect(await getBlame(unc, 'code.js', {}, empty.headOid)).toEqual({ kind: 'unchanged' })
    expect(reads.filter((read) => read.args[0] === 'blame').length).toBe(count)
  })
})
