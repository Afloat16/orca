import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(process.env.ORCA_START_DIR_REPLAY_ROOT)
const source = process.env.ORCA_START_DIR_SOURCE_COMMIT
const base = process.env.ORCA_START_DIR_BASE
const phase = process.argv[2]
assert.ok(phase === 'baseline' || phase === 'fixed')
const expectedCommit = phase === 'baseline' ? base : source
const testPath = 'tests/e2e/golden-journeys/automation-start-dir-proof.spec.ts'
assert.ok(!existsSync(join(root, testPath)), 'Validation spec must not replace a repository file')
const output = join(import.meta.dirname, 'evidence', phase)
mkdirSync(output, { recursive: true })
const env = { ...process.env, ORCA_START_DIR_PROOF_PHASE: phase }
delete env.SKIP_BUILD
try {
  execFileSync('git', ['checkout', '--detach', expectedCommit], { cwd: root, stdio: 'inherit' })
  execFileSync(process.execPath, [join(import.meta.dirname, 'prepare.mjs')], { cwd: root, env, stdio: 'inherit' })
  copyFileSync(join(import.meta.dirname, 'automation-start-dir-proof.spec.ts'), join(root, testPath))
  const result = spawnSync('pnpm', ['test:e2e', testPath, '--workers=1', '--reporter=list'], {
    cwd: root, env, encoding: 'utf8', maxBuffer: 128 * 1024 * 1024, timeout: 20 * 60_000
  })
  const log = `${result.stdout ?? ''}${result.stderr ?? ''}`
  writeFileSync(join(output, 'e2e.log'), log)
  console.log((result.stdout ?? '').slice(-20_000))
  console.error((result.stderr ?? '').slice(-12_000))
  for (const file of ['launches.jsonl', 'launches-inputs.jsonl', 'launches.jsonl.requests.jsonl']) {
    const path = join(import.meta.dirname, file)
    if (existsSync(path)) copyFileSync(path, join(output, file))
  }
  assert.equal(result.status, 0, `${phase} actual-app replay failed: ${result.error ?? result.signal ?? ''}`)
  assert.ok(existsSync(join(output, 'chat-start-directory.png')))
} finally {
  rmSync(join(root, testPath), { force: true })
  execFileSync('git', ['checkout', '--detach', source], { cwd: root, stdio: 'inherit' })
}
