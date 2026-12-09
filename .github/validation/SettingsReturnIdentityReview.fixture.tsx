import { useRef, useState } from 'react'
import { defineFixture } from '@/component-fixtures/component-fixture'
import { useAppStore } from '@/store'
import { ConfirmationDialogProvider } from '@/components/dismiss/confirmation/confirmation-dialog'
import { setLocalRuntimeCapabilitiesForTests } from '@/runtime/hosts/capabilities/local-runtime-capabilities'
import { captureHostIdentityFence } from '@/runtime/rpc/environment-revisions/host-identity-fence'
import { McpServersSettings } from '../mcp-servers/McpServersSettings'
import { useSettingsReturnPosition } from './use-settings-return-position'
import { useSettingsVisitState } from './use-settings-visit-state'
import { rememberSettingsVisit, type SettingsVisitPosition } from './settings-visit-memory'
import type { SettingsStoreModel } from './use-settings-store-model'
import type { SettingsInteractionController } from './use-settings-interaction-controller'

const fixed = import.meta.env.VITE_SETTINGS_IDENTITY_MODE === 'after'
const savedOffset = 180
const local = { kind: 'local' as const }
const savedServer = { id: 'saved-server', title: 'Previous name', host: null }
const files = { grok: false, cursor: false, droid: false, antigravity: false }
let active: any = null
let pendingList: (() => void) | null = null
let calls: string[] = []
let currentScenario = ''

function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message)
}
const paint = () =>
  new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  )
async function until(predicate: () => boolean, label: string) {
  const deadline = performance.now() + 5000
  while (!predicate()) {
    if (performance.now() > deadline)
      throw new Error(`Timed out: ${label}; calls=${JSON.stringify(calls)}`)
    await paint()
  }
}

function server(id: string, name: string) {
  return {
    id,
    name,
    detail: `https://${id}.example.invalid/mcp`,
    transport: 'http',
    remote: true,
    agentsOff: [],
    workspaces: { later: true, on: [], off: [] },
    sharedProcess: false
  }
}

function setup(scenario: string) {
  currentScenario = scenario
  active = null
  pendingList = null
  calls = []
  const position: SettingsVisitPosition = {
    sectionId:
      scenario === 'generalChanged'
        ? 'general'
        : scenario === 'projectChanged'
          ? 'repo:review'
          : 'mcp-servers',
    scrollTop: savedOffset,
    host: local,
    generalSubPage: scenario === 'generalChanged' ? 'folder' : null,
    projectSubPage: scenario === 'projectChanged' ? 'general' : null,
    mcpServerSubPage:
      scenario === 'listReturn' || scenario === 'generalChanged' || scenario === 'projectChanged'
        ? null
        : { ...savedServer }
  }
  rememberSettingsVisit(position)
  setLocalRuntimeCapabilitiesForTests(['mcp-servers.v1'])
  const identity = captureHostIdentityFence({ target: local, at: 'local' })
  useAppStore.setState({
    repos: [],
    localDetectedAgentIdsByContext: { host: [], 'host\u0000all-agents': [] },
    repoCatalogByHost: { local: { identity, repoIds: [] } },
    folderWorkspaceCatalogByHost: { local: { identity, workspaceIds: [] } }
  } as any)
  const servers =
    scenario === 'removedServer'
      ? Array.from({ length: 18 }, (_, index) =>
          server(`remaining-${index}`, `Remaining server ${index + 1}`)
        )
      : [server(savedServer.id, 'Renamed server')]
  let firstList = true
  Reflect.set(window.api, 'runtime', {
    ...window.api.runtime,
    getStatus: async () => ({ capabilities: ['mcp-servers.v1'] }),
    call: async ({ method, params }: { method: string; params?: { id?: string } }) => {
      calls.push(method)
      if (method === 'mcpServers.list') {
        if (firstList) {
          firstList = false
          await new Promise<void>((resolve) => {
            pendingList = resolve
          })
        }
        return { ok: true, result: { servers: structuredClone(servers), agentFiles: files } }
      }
      if (method === 'mcpServers.discover') return { ok: true, result: { servers: [] } }
      if (method === 'mcpServers.problems') return { ok: true, result: { problems: {} } }
      if (method === 'mcpServers.cancelProblems') return { ok: true, result: {} }
      if (method === 'mcpServers.details') {
        check(params?.id === savedServer.id, 'Unexpected MCP details identity')
        return {
          ok: true,
          result: {
            id: savedServer.id,
            version: 'fixture-v1',
            server: {
              name: 'Renamed server',
              url: 'https://saved-server.example.invalid/mcp',
              transport: 'http',
              headers: Array.from({ length: 4 }, (_, index) => ({
                key: `X-Header-${index + 1}`,
                configured: true
              }))
            }
          }
        }
      }
      throw new Error(`Unexpected runtime method: ${method}`)
    }
  })
}

function Review({ mcp }: { mcp: boolean }) {
  const visit = useSettingsVisitState(null)
  const [node, setNode] = useState<HTMLDivElement | null>(null)
  const [ready, setReady] = useState(false)
  const pendingNavSectionRef = useRef<string | null>(null)
  const pendingScrollTargetRef = useRef<string | null>(null)
  const model = {
    ...visit,
    settingsNavigationTarget: null,
    settingsHostScope: { target: local },
    settingsSearchQuery: '',
    nativeAccounts: false
  } as SettingsStoreModel
  useSettingsReturnPosition(model, {
    contentScrollElement: node,
    pendingNavSectionRef,
    pendingScrollTargetRef
  } as SettingsInteractionController)
  active = { visit, node, setReady }
  return (
    <ConfirmationDialogProvider>
      <div className="bg-background p-4">
        <h1 className="mb-3 text-lg font-semibold">Settings return position — {currentScenario}</h1>
        <div
          ref={setNode}
          data-review-scroller=""
          className="scrollbar-sleek overflow-y-auto"
          style={{ height: 220 }}
        >
          {mcp ? (
            <McpServersSettings
              target={local}
              subPage={visit.mcpServerSubPage}
              onSubPage={visit.setMcpServerSubPage}
            />
          ) : (
            <div data-review-content="" style={{ height: ready ? 1000 : 40 }}>
              <h2>
                {visit.generalSubPage ??
                  visit.projectSubPage ??
                  visit.mcpServerSubPage?.title ??
                  'MCP server list'}
              </h2>
              {ready ? <p className="mt-8">Loaded settings content</p> : <p>Reading settings…</p>}
            </div>
          )}
        </div>
        <output data-review-receipt="" className="mt-3 block text-sm" />
      </div>
    </ConfirmationDialogProvider>
  )
}

async function starting(frame: HTMLElement) {
  await until(() => Boolean(active?.node), 'attached real scroll container')
  const node = frame.querySelector<HTMLDivElement>('[data-review-scroller]')
  check(node === active.node && node.clientHeight === 220, 'Missing bounded real scroll container')
  check(
    node.scrollTop === 0 && node.scrollHeight - node.clientHeight < savedOffset,
    'Initial loading page must not already permit restoration'
  )
  return node
}

async function finish(frame: HTMLElement, node: HTMLDivElement, shouldRestore: boolean) {
  check(
    node.scrollHeight - node.clientHeight >= savedOffset,
    'Actual rendered content must be tall enough to expose stale restoration'
  )
  await paint()
  await paint()
  const expected = shouldRestore || !fixed ? savedOffset : 0
  check(
    node.scrollTop === expected,
    `Wrong actual scroll offset: ${node.scrollTop}; expected ${expected}`
  )
  const receipt = {
    scenario: currentScenario,
    mode: fixed ? 'after' : 'before',
    scrollTop: node.scrollTop,
    expected,
    scrollHeight: node.scrollHeight,
    clientHeight: node.clientHeight,
    subpage: active.visit.mcpServerSubPage,
    general: active.visit.generalSubPage,
    project: active.visit.projectSubPage,
    calls
  }
  frame.querySelector('[data-review-receipt]')!.textContent = JSON.stringify(receipt)
  console.log('SETTINGS_RETURN_IDENTITY_RECEIPT ' + JSON.stringify(receipt))
}

async function verifyMcp(frame: HTMLElement, removed: boolean) {
  const node = await starting(frame)
  await until(() => pendingList !== null, 'actual MCP component requested saved server list')
  pendingList!()
  if (removed) {
    await until(
      () =>
        active.visit.mcpServerSubPage === null &&
        node.textContent?.includes('Remaining server 18') === true,
      'McpServerPage onBack and actual list rows'
    )
    check(!node.querySelector('h2'), 'Removed server must no longer show the detail page')
    check(
      calls.filter((method) => method === 'mcpServers.list').length === 2,
      'Both actual detail and list owners must read the MCP catalog'
    )
  } else {
    await until(
      () =>
        active.visit.mcpServerSubPage?.title === 'Renamed server' &&
        node.querySelector('h2')?.textContent === 'Renamed server' &&
        node.querySelectorAll('input').length > 2,
      'actual renamed server title and details loaded'
    )
    check(
      active.visit.mcpServerSubPage.id === savedServer.id &&
        active.visit.mcpServerSubPage.host === null,
      'Renaming must preserve server and host identity'
    )
  }
  await finish(frame, node, !removed)
}

async function verifyIdentity(frame: HTMLElement, scenario: string) {
  const node = await starting(frame)
  if (scenario === 'serverChanged')
    active.visit.setMcpServerSubPage({
      id: 'different-server',
      title: savedServer.title,
      host: null
    })
  if (scenario === 'serverHostChanged')
    active.visit.setMcpServerSubPage({ ...savedServer, host: 'other-host' })
  if (scenario === 'generalChanged') active.visit.setGeneralSubPage('editor')
  if (scenario === 'projectChanged') active.visit.setProjectSubPage('hooks')
  active.setReady(true)
  await until(
    () => node.querySelector<HTMLElement>('[data-review-content]')?.offsetHeight === 1000,
    'new settings content rendered'
  )
  await finish(frame, node, scenario === 'listReturn')
}

function fixture(scenario: string, mcp = false) {
  return defineFixture({
    width: 760,
    setup: () => setup(scenario),
    render: () => <Review mcp={mcp} />,
    interact: (frame) =>
      mcp ? verifyMcp(frame, scenario === 'removedServer') : verifyIdentity(frame, scenario)
  })
}

export const removedServer = fixture('removedServer', true)
export const renamedServer = fixture('renamedServer', true)
export const serverChanged = fixture('serverChanged')
export const serverHostChanged = fixture('serverHostChanged')
export const generalChanged = fixture('generalChanged')
export const projectChanged = fixture('projectChanged')
export const listReturn = fixture('listReturn')
