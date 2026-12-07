import { setImmediate } from 'node:timers/promises'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { StreamableHTTPError } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js'
import { expect, it } from 'vitest'
import { HttpBridge, type UpstreamTransport } from './mcp-http-bridge'

it('does not let an old session answer a request pending on its replacement', async () => {
  const [client, stdio] = InMemoryTransport.createLinkedPair()
  const received: JSONRPCMessage[] = []
  client.onmessage = (message) => received.push(message)
  await client.start()
  const first: UpstreamTransport = {
    start: async () => {},
    send: async (message) => {
      if ('id' in message && message.id === 2) {
        throw new StreamableHTTPError(404, 'Session expired')
      }
    },
    terminateSession: async () => {},
    close: async () => {},
    setProtocolVersion: () => {}
  }
  const second: UpstreamTransport = {
    ...first,
    send: async (message) => {
      if ('id' in message && message.id === 2) {
        second.onmessage?.({ jsonrpc: '2.0', id: 2, result: { tools: [] } })
      }
    }
  }
  const transports = [first, second]
  const connection = { on: true as const, url: 'https://mcp.example.test', headers: {} }
  const shutdown = Promise.withResolvers<void>()
  const run = new HttpBridge(
    stdio,
    connection,
    async () => connection,
    () => transports.shift()!
  ).run(shutdown.promise)
  try {
    await client.send({ jsonrpc: '2.0', id: 3, method: 'tools/list' })
    await setImmediate()
    await client.send({ jsonrpc: '2.0', id: 2, method: 'tools/list' })
    await setImmediate()
    expect(received).toContainEqual({
      jsonrpc: '2.0',
      id: 3,
      error: { code: -32000, message: 'The MCP session was replaced.' }
    })
    received.length = 0
    await client.send({ jsonrpc: '2.0', id: 3, method: 'tools/list' })
    await setImmediate()
    first.onmessage?.({ jsonrpc: '2.0', id: 3, result: { tools: [{ name: 'stale' }] } })
    second.onmessage?.({ jsonrpc: '2.0', id: 3, result: { tools: [{ name: 'current' }] } })
    expect([...received]).toEqual([
      { jsonrpc: '2.0', id: 3, result: { tools: [{ name: 'current' }] } }
    ])
  } finally {
    shutdown.resolve()
    await run
    await client.close()
  }
})
