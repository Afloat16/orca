import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(process.env.ORCA_START_DIR_REPLAY_ROOT)
const base = process.env.ORCA_START_DIR_BASE
const output = join(import.meta.dirname, 'evidence')
mkdirSync(output, { recursive: true })
const sources = [
  'src/shared/rpc-contract/automations/automation-params.ts',
  'src/main/ipc/pty/host-env/spawn-startup-target.ts',
  'src/main/persistence/scheduling-automations/automation-run-operations.ts',
  'src/shared/automations/history/automation-run.ts',
  'src/main/automations/observation/runtime-chat-run-observer.ts'
]
const tests = [
  'src/shared/rpc-contract/automations/automation-start-dir.test.ts',
  'src/main/ipc/pty/host-env/spawn-required-cwd.test.ts',
  'src/main/persistence/scheduling-automations/automation-run-operations.test.ts',
  'src/main/automations/observation/runtime-chat-run-observer-race.test.ts'
]
const fixed = new Map(sources.map((path) => [path, readFileSync(join(root, path))]))
const report = join(output, 'baseline-unit.json')
try {
  for (const path of sources) {
    writeFileSync(join(root, path), execFileSync('git', ['show', `${base}:${path}`], { cwd: root }))
  }
  const result = spawnSync('pnpm', ['test', ...tests, '--maxWorkers=2', '--reporter=json', `--outputFile=${report}`], {
    cwd: root, env: process.env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024
  })
  const log = `${result.stdout ?? ''}${result.stderr ?? ''}`
  writeFileSync(join(output, 'baseline-unit.log'), log)
  console.log(log)
  assert.equal(result.status, 1, 'Baseline must fail the new invariants, not fail to execute')
  const parsed = JSON.parse(readFileSync(report, 'utf8'))
  const failures = parsed.testResults.flatMap((file) => file.assertionResults).filter((test) => test.status === 'failed')
  assert.equal(failures.length, 4)
  for (const title of [
    'keeps a portable workspace-relative start folder through create and edit',
    'keeps a required start folder after it disappears so the provider refuses it',
    'pins the dispatch start folder across later run updates',
    'settles a committed turn when a later point read overtakes the running snapshot'
  ]) {
    const failure = failures.find((test) => test.title === title)
    assert.ok(failure, title)
    assert.match(failure.failureMessages.join('\n'), /AssertionError: expected/)
  }
  console.log('Baseline failed the three directory invariants and the completion race invariant at their expected assertions.')
} finally {
  for (const [path, content] of fixed) writeFileSync(join(root, path), content)
}
