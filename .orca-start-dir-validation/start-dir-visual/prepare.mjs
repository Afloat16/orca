import assert from 'node:assert/strict'
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = process.env.ORCA_START_DIR_REPLAY_ROOT
const here = import.meta.dirname
const source = readFileSync(join(root, 'tests/e2e/fixtures/structured-claude-stub.cjs'), 'utf8')
const target = "const replyText = prompt.includes('long-reply') ? longReply() : 'Stub reply.'"
assert.ok(source.includes(target))
writeFileSync(join(here, 'structured-fixture.cjs'), source.replace(target,
  "const replyText = 'Agent start directory: `' + process.cwd() + '`\\n\\nLocal MCP server directory: `' + process.env.ORCA_START_DIR_MCP_CWD + '`'"))
const terminal = readFileSync(join(root, 'tests/e2e/fixtures/golden-stub-agent/golden-stub-agent.js'), 'utf8')
const ready = '      `[${READY_MARKER}]`,'
assert.ok(terminal.includes(ready))
writeFileSync(join(here, 'terminal-fixture.cjs'), terminal.replace(ready,
  ready + "\n      `Agent start directory: ${process.cwd()}`,\n      `Local MCP server directory: ${process.env.ORCA_START_DIR_MCP_CWD}`,"))
mkdirSync(join(here, 'bin'), { recursive: true })
const quote = (value) => "'" + value.replaceAll("'", "'\\''") + "'"
writeFileSync(join(here, 'bin/claude'), `#!/bin/sh\nexec ${quote(process.execPath)} ${quote(join(here, 'agent.cjs'))} ${quote(join(here, 'launches.jsonl'))} "$@"\n`)
chmodSync(join(here, 'bin/claude'), 0o755)
writeFileSync(join(here, 'launches.jsonl'), '')
