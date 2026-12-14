import React from 'react'
import { createRoot } from 'react-dom/client'
import { NativeChatMcpApps } from '@orca-fixture/apps'
import { NativeChatVisualOwnerContext } from '@orca-fixture/owner'
import { ChatTurnActivitySetting } from '@orca-fixture/settings'
import { useAppStore, updateSettings, settingsSnapshot } from './store'
import appHtml from '@orca-fixture/app-html'

const reads: string[] = []
Object.assign(window, {
  api: { updater: { getVersion: async () => 'fixture' } },
  fixtureCall: async (_target: unknown, method: string, params: { itemId: string }) => {
    if (method !== 'agentSession.mcpAppDocument') throw new Error('Unexpected fixture RPC: ' + method)
    reads.push(params.itemId)
    return { ok: true, snapshot: { html: appHtml, input: {}, result: { content: [] } } }
  },
  displayFixture: {
    snapshot: () => ({ settings: settingsSnapshot(), reads: [...reads] }),
    updateSettings
  }
})

const blocks = ['APP-101', 'APP-102', 'APP-103'].map((itemId) => ({
  type: 'tool-call', name: 'getIssue', input: { key: itemId },
  mcpApp: { itemId, server: itemId, tool: 'getIssue', resourceUri: 'ui://fixture/ticket', prefersBorder: true }
}))
function Fixture() {
  const settings = useAppStore((value) => value.settings)
  return <main>
    <header><h1>Interactive tool results</h1><p>Production Orca components · three fictional tickets · local SDK fixture</p></header>
    <aside><ChatTurnActivitySetting settings={settings} updateSettings={updateSettings} /></aside>
    <article data-native-chat-scheme="dark">
      <p className="request">Summarize the three tickets and the next step.</p>
      <NativeChatVisualOwnerContext value={{ target: { kind: 'local' }, sessionId: 'fixture-session', worktreeId: 'fixture-workspace' }}>
        <NativeChatMcpApps blocks={blocks} />
      </NativeChatVisualOwnerContext>
      <p className="answer">The three tickets are ready for review. Start with APP-101, then review the two follow-ups.</p>
    </article>
  </main>
}
createRoot(document.getElementById('root')!).render(<Fixture />)
