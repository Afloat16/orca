const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')

const [log, ...args] = process.argv.slice(2)
const native = args.includes('stream-json')
if (!args.includes('--version') && !args.includes('-v')) {
  const probe = JSON.parse(execFileSync(process.execPath, [path.join(__dirname, 'probe.mjs')], {
    env: process.env, encoding: 'utf8', timeout: 15_000
  }))
  fs.appendFileSync(log, `${JSON.stringify({ kind: 'cwd-proof', pid: process.pid, native, args, ...probe })}\n`)
  process.env.ORCA_START_DIR_MCP_CWD = probe.mcpCwd
}
const fixture = path.join(__dirname, native || args.includes('--version') || args.includes('-v') ? 'structured-fixture.cjs' : 'terminal-fixture.cjs')
process.argv = [process.execPath, fixture, ...(native || args.includes('--version') || args.includes('-v') ? [log] : []), ...args]
require(fixture)
