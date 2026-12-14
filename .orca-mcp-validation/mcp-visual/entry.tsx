import React, { useRef } from 'react'
import { createRoot } from 'react-dom/client'
import { NativeChatMcpAppFrame } from '@orca-fixture/component'
import appHtml from '@orca-fixture/app-html'

const pending = Promise.withResolvers<unknown>()
Object.assign(window, {
  fixtureCall: async (_target: unknown, method: string, params: { name?: string }) => {
    if (method !== 'agentSession.mcpAppCallTool') throw new Error(`Unexpected fixture RPC: ${method}`)
    if (params.name === 'barrier') return { ok: true, value: { content: [] } }
    if (params.name !== 'delayed-fixture') throw new Error(`Unexpected fixture tool: ${params.name}`)
    return { ok: true, value: await pending.promise }
  },
  completeProvider: () => pending.resolve({ content: [{ type: 'text', text: 'Delayed fixture result' }] })
})
function Fixture() {
  const scope = useRef<HTMLDivElement>(null)
  return <main>
    <h1>MCP App request cancellation</h1>
    <p>Actual NativeChatMcpAppFrame and SDK 1.7.5 · seeded local provider response</p>
    <div ref={scope} data-native-chat-scheme="dark">
      <NativeChatMcpAppFrame
        row={{ target: { kind: 'local' }, sessionId: 'fixture-session', itemId: 'fixture-item' }}
        app={{ itemId: 'fixture-item', server: 'Cancellation fixture', tool: 'delayed-fixture', resourceUri: 'ui://fixture/cancellation', prefersBorder: true }}
        snapshot={{ html: appHtml, input: {}, result: { content: [] } }}
        appVersion="fixture"
        themeScope={scope}
        onRetired={() => { throw new Error('Fixture frame retired unexpectedly') }}
        onReopen={() => { throw new Error('Fixture frame reopened unexpectedly') }}
      />
    </div>
    <p className="scope">This checks cancellation replies only. It does not reproduce Datadog authentication, server latency, or Claude hook payloads.</p>
  </main>
}
createRoot(document.getElementById('root')!).render(<Fixture />)
