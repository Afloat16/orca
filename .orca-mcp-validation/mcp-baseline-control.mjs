import assert from 'node:assert/strict'
import { spawnSync, execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(process.env.ORCA_MCP_REPLAY_ROOT)
const source = 'src/renderer/src/components/native-chat/mcp-apps/mcp-app-host.ts'
const test = 'src/renderer/src/components/native-chat/mcp-apps/mcp-app-host.test.ts'
const file = join(root, source)
const fixed = readFileSync(file)
const output = join(import.meta.dirname, 'mcp-cancellation/baseline')
mkdirSync(output, { recursive: true })
try {
  writeFileSync(file, execFileSync('git', ['show', `0e1c9341d879a778cd1dacd2be69f1cb47b08205:${source}`], { cwd: root }))
  const result = spawnSync('pnpm', ['test', test, '--maxWorkers=2'], { cwd: root, env: process.env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  const log = `${result.stdout ?? ''}${result.stderr ?? ''}`
  writeFileSync(join(output, 'unit-ci.log'), log)
  console.log(log)
  assert.notEqual(result.status, 0, 'Baseline unexpectedly passed the regression')
  assert.match(log, /AssertionError: expected/)
  assert.match(log, /late success/)
  assert.match(log, /late failure/)
  console.log('Baseline control failed at the expected cancelled-reply invariant.')
} finally {
  writeFileSync(file, fixed)
}
