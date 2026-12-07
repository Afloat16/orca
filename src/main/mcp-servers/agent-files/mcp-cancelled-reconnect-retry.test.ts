import { setImmediate } from 'node:timers/promises'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { StreamableHTTPError } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js'
import { expect, it } from 'vitest'
import { HttpBridge, type UpstreamTransport } from './mcp-http-bridge'

it('does not replay a cancelled tool call after reconnecting', async () => {
  const [client, stdio] = InMemoryTransport.createLinkedPair()
  const received: JSONRPCMessage[] = []
  client.onmessage = (message) => received.push(message)
  await client.start()
  const connection = { on: true as const, url: 'https://mcp.example.test', headers: {} }
  const reconnecting = Promise.withResolvers<void>()
  const reconnected = Promise.withResolvers<typeof connection>()
  const applied: string[] = []
  const first: UpstreamTransport = {
    start: async () => {},
    send: async () => {
      throw new StreamableHTTPError(404, 'Session expired')
    },
    terminateSession: async () => {},
    close: async () => {},
    setProtocolVersion: () => {}
  }
  const second: UpstreamTransport = {
    ...first,
    send: async (message) => {
      if ('method' in message && message.method === 'tools/call' && 'id' in message) {
        applied.push(String(message.params?.name))
        second.onmessage?.({ jsonrpc: '2.0', id: message.id, result: { content: [] } })
      }
    }
  }
  const transports = [first, second]
  const shutdown = Promise.withResolvers<void>()
  const bridge = new HttpBridge(
    stdio,
    connection,
    async () => {
      reconnecting.resolve()
      return await reconnected.promise
    },
    () => transports.shift()!
  )
  const run = bridge.run(shutdown.promise)
  try {
    await client.send({
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'cancelled' }
    })
    await reconnecting.promise
    await client.send({
      jsonrpc: '2.0',
      method: 'notifications/cancelled',
      params: { requestId: 2 }
    })
    await setImmediate()
    reconnected.resolve(connection)
    await setImmediate()
    await client.send({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'kept' } })
    await setImmediate()
    expect([...applied]).toEqual(['kept'])
    expect([...received]).toEqual([{ jsonrpc: '2.0', id: 3, result: { content: [] } }])
  } finally {
    reconnected.resolve(connection)
    shutdown.resolve()
    await run
    await client.close()
  }
})
