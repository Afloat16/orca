import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const require = createRequire(join(process.env.ORCA_START_DIR_REPLAY_ROOT, 'package.json'))
const sdk = async (name) => import(pathToFileURL(require.resolve(`@modelcontextprotocol/sdk/${name}`)).href)

if (process.argv[2] === 'server') {
  const [{ McpServer }, { StdioServerTransport }] = await Promise.all([
    sdk('server/mcp.js'), sdk('server/stdio.js')
  ])
  const server = new McpServer({ name: 'start-directory-fixture', version: '1.0.0' })
  server.registerTool('report-cwd', { inputSchema: {}, description: 'Report this local fixture process working directory.' }, async () => ({
    content: [{ type: 'text', text: process.cwd() }]
  }))
  await server.connect(new StdioServerTransport())
} else {
  const [{ Client }, { StdioClientTransport }] = await Promise.all([
    sdk('client/index.js'), sdk('client/stdio.js')
  ])
  const client = new Client({ name: 'start-directory-agent-fixture', version: '1.0.0' })
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [fileURLToPath(import.meta.url), 'server'],
    env: { ...process.env },
    stderr: 'pipe'
  })
  try {
    await client.connect(transport)
    const reply = await client.callTool({ name: 'report-cwd', arguments: {} })
    const cwd = reply.content?.find((item) => item.type === 'text')?.text
    assert.equal(typeof cwd, 'string')
    process.stdout.write(JSON.stringify({ cwd: process.cwd(), mcpCwd: cwd }))
  } finally {
    await client.close()
  }
}
