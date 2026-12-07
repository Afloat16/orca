import { once } from 'node:events'
import { setImmediate } from 'node:timers/promises'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { ErrorCode } from '@modelcontextprotocol/sdk/types.js'
import { spawnProcess } from '@orca/process-host'
import { expect, it } from 'vitest'
import { ChildStdioMcpTransport } from './child-stdio-mcp-transport'

it('rejects pending MCP requests when stdout ends while the server stays alive', async () => {
  const script = [
    "const { createInterface } = require('node:readline')",
    "const { closeSync } = require('node:fs')",
    'setInterval(() => {}, 1000)',
    "createInterface({ input: process.stdin }).on('line', (line) => {",
    '  const message = JSON.parse(line)',
    "  if (message.method === 'initialize') {",
    '    process.stdout.write(JSON.stringify({',
    "      jsonrpc: '2.0', id: message.id,",
    '      result: { protocolVersion: message.params.protocolVersion,',
    "        capabilities: { tools: {} }, serverInfo: { name: 'eof-server', version: '1' } }",
    "    }) + '\\n')",
    "  } else if (message.method === 'tools/list') {",
    '    closeSync(1)',
    '  }',
    '})'
  ].join('\n')
  const child = spawnProcess({
    program: process.env.ORCA_TEST_NODE_EXECUTABLE ?? process.execPath,
    args: ['-e', script],
    stdio: 'pipe',
    timeoutMs: null
  })
  const exited = once(child, 'close')
  child.stderr.resume()
  const transport = new ChildStdioMcpTransport(child)
  const client = new Client({ name: 'eof-client', version: '1' })
  try {
    await client.connect(transport)
    const ended = once(child.stdout, 'end')
    const result = client.listTools().then(
      () => 'unexpected success',
      (error: unknown) =>
        error instanceof Error && 'code' in error ? error.code : 'unexpected error'
    )
    await ended
    expect(child.exitCode).toBeNull()
    expect(await Promise.race([result, setImmediate('still pending')])).toBe(
      ErrorCode.ConnectionClosed
    )
  } finally {
    await client.close()
    child.kill('SIGKILL')
    await exited
  }
})
