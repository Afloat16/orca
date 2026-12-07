import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { ErrorCode, McpError, ResultSchema } from '@modelcontextprotocol/sdk/types.js'
import { expect, it } from 'vitest'
import { agentSessionPeer, McpPeer } from './shared-mcp-peer'

it('keeps the accepted log filter when the child refuses a later level change', async () => {
  let started!: () => void
  let finish!: () => void
  const warningStarted = new Promise<void>((resolve) => (started = resolve))
  const warningReady = new Promise<void>((resolve) => (finish = resolve))
  const session = agentSessionPeer(
    {
      protocolVersion: '2025-11-25',
      capabilities: { logging: {} },
      serverInfo: { name: 'fixture', version: '1' }
    },
    async (level) => {
      if (level === 'warning') {
        started()
        await warningReady
      }
      if (level === 'error') {
        throw new McpError(ErrorCode.InternalError, 'logger busy')
      }
    }
  )
  const client = new McpPeer()
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  await session.peer.connect(serverSide)
  await client.connect(clientSide)
  try {
    await client.request({ method: 'logging/setLevel', params: { level: 'info' } }, ResultSchema)
    await expect(
      client.request({ method: 'logging/setLevel', params: { level: 'error' } }, ResultSchema)
    ).rejects.toThrow('logger busy')

    expect(session.wants('info')).toBe(true)
    expect(session.level()).toBe('info')
    await client.request({ method: 'logging/setLevel', params: { level: 'debug' } }, ResultSchema)
    expect(session.wants('debug')).toBe(true)

    const warning = client.request(
      { method: 'logging/setLevel', params: { level: 'warning' } },
      ResultSchema
    )
    await warningStarted
    const refused = expect(
      client.request({ method: 'logging/setLevel', params: { level: 'error' } }, ResultSchema)
    ).rejects.toThrow('logger busy')
    finish()
    await warning
    await refused
    expect(session.level()).toBe('warning')
    expect(session.wants('warning')).toBe(true)
  } finally {
    await client.close()
    await session.peer.close()
  }
})
