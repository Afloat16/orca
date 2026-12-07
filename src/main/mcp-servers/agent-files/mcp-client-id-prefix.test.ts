import { setImmediate } from 'node:timers/promises'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import type { JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js'
import { expect, it } from 'vitest'
import { HttpBridge, type UpstreamTransport } from './mcp-http-bridge'

it('delivers an agent reply whose string ID shares the replay-handshake prefix', async () => {
  const [client, stdio] = InMemoryTransport.createLinkedPair()
  const received: JSONRPCMessage[] = []
  client.onmessage = (message) => received.push(message)
  await client.start()
  const upstream: UpstreamTransport = {
    start: async () => {},
    send: async (message) => {
      if ('id' in message) {
        upstream.onmessage?.({ jsonrpc: '2.0', id: message.id, result: { tools: [] } })
      }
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
    await client.send({ jsonrpc: '2.0', id: 'orca-reconnect-client', method: 'tools/list' })
    await setImmediate()
    expect([...received]).toEqual([
      { jsonrpc: '2.0', id: 'orca-reconnect-client', result: { tools: [] } }
    ])
  } finally {
    shutdown.resolve()
    await run
    await client.close()
  }
})
