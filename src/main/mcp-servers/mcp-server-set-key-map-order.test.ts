import { expect, it } from 'vitest'
import { mcpServerSetKey } from './mcp-server-set-key'

it('keeps map reordering from invalidating a kept agent while actual launch changes still do', async () => {
  const secret = Promise.resolve(Buffer.alloc(32, 17))
  const server = {
    name: 'fixture',
    command: 'node',
    args: ['server.js', '--port', '9000'],
    env: { REGION: 'eu', TOKEN: 'fixture-token' }
  }
  const http = {
    name: 'remote',
    url: 'https://example.test/mcp',
    headers: { authorization: 'Bearer fixture', 'x-region': 'eu' }
  }
  const initial = await mcpServerSetKey([server, http], secret)
  expect(
    await mcpServerSetKey(
      [
        { ...server, env: { TOKEN: 'fixture-token', REGION: 'eu' } },
        { ...http, headers: { 'x-region': 'eu', authorization: 'Bearer fixture' } }
      ],
      secret
    )
  ).toBe(initial)
  expect(
    await mcpServerSetKey(
      [{ ...server, env: { REGION: 'us', TOKEN: 'fixture-token' } }, http],
      secret
    )
  ).not.toBe(initial)
  expect(
    await mcpServerSetKey([{ ...server, args: ['--port', '9000', 'server.js'] }, http], secret)
  ).not.toBe(initial)
})
