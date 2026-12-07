import { setImmediate } from 'node:timers/promises'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js'
import { expect, it } from 'vitest'
import { HttpBridge, type UpstreamTransport } from './mcp-http-bridge'

it('fails a request when the transport closes before its send settles', async () => {
  const [client, stdio] = InMemoryTransport.createLinkedPair()
  const received: JSONRPCMessage[] = []
  client.onmessage = (message) => received.push(message)
  await client.start()
  const upstream: UpstreamTransport = {
    start: async () => {},
    send: async () => {
      upstream.onclose?.()
    },
    terminateSession: async () => {},
    close: async () => {},
    setProtocolVersion: () => {}
  }
  const connection = { on: true as const, url: 'https://mcp.example.test', headers: {} }
  const shutdown = Promise.withResolvers<void>()
  const run = new HttpBridge(
    stdio,
    connection,
    async () => connection,
    () => upstream
  ).run(shutdown.promise)
  try {
    await client.send({ jsonrpc: '2.0', id: 7, method: 'tools/list' })
    await setImmediate()
    expect([...received]).toEqual([
      { jsonrpc: '2.0', id: 7, error: { code: -32000, message: 'The MCP connection closed.' } }
    ])
  } finally {
    shutdown.resolve()
    await run
    await client.close()
  }
})
