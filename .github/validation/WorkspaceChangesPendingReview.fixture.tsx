import { defineFixture } from '@/component-fixtures/component-fixture'
import { useAppStore } from '@/store'
import { openWorkspaceChanges } from '@/lib/source-control/workspace-changes-tab'
import { gitGraphScope } from '@/lib/source-control/graph/git-graph-tab'
import { clearRuntimeCompatibilityCache } from '@/runtime/rpc/compatibility/runtime-compatibility-cache'
import {
  RUNTIME_PROTOCOL_VERSION,
  MIN_COMPATIBLE_RUNTIME_CLIENT_VERSION
} from '../../../../../shared/remote-runtime/protocol/protocol-version'
import { menu as original } from './TabBarWorkspaceChanges.fixture'

const mode = import.meta.env.VITE_CHANGES_REVIEW_MODE
const WT = 'changes-repo::/fixture/review-workspace'
const OTHER = 'other-repo::/fixture/review-workspace'
const ENV = 'changes-review-host'
const HOST = `runtime:${ENV}`
const HEAD = 'b'.repeat(40)
const BASE = 'a'.repeat(40)
let scenario = ''
let requests: { host: string; path: string; resolve: (value: any) => void }[] = []
let opened: Promise<void>[] = []
let baseCalls: { host: string; repoId: string }[] = []
let compareCalls: { host: string; baseRef: string }[] = []
let settingsWrites: any[] = []
const interactions = new WeakMap<HTMLElement, Promise<void>>()

function check(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message)
}
function equal(actual: unknown, expected: unknown, label: string) {
  check(
    JSON.stringify(actual) === JSON.stringify(expected),
    `${label}: actual=${JSON.stringify(actual)} expected=${JSON.stringify(expected)}`
  )
}
const paint = () =>
  new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  )
async function until(predicate: () => boolean, label: string) {
  const deadline = performance.now() + 5000
  while (!predicate()) {
    if (performance.now() > deadline)
      throw new Error(`Timed out: ${label}; requests=${requests.length}`)
    await paint()
  }
}
function status(path = 'src/fresh.ts') {
  return {
    entries: path ? [{ path, status: 'modified', area: 'unstaged', added: 1, removed: 0 }] : [],
    conflictOperation: 'unknown',
    head: HEAD,
    branch: 'feature'
  }
}
function compare(host: string, baseRef: string) {
  compareCalls.push({ host, baseRef })
  return {
    summary: {
      baseRef,
      baseOid: BASE,
      compareRef: 'HEAD',
      headOid: HEAD,
      mergeBase: BASE,
      changedFiles: 1,
      status: 'ready'
    },
    entries: [{ path: 'src/committed.ts', status: 'modified', added: 2, removed: 0 }]
  }
}
function readStatus(host: string, path: string) {
  if (scenario === 'customizer') return Promise.resolve(status())
  return new Promise<any>((resolve) => requests.push({ host, path, resolve }))
}
function readBase(host: string, repoId: string) {
  baseCalls.push({ host, repoId })
  return { defaultBaseRef: scenario === 'localNoBase' ? null : 'main', remoteCount: 1 }
}
function groups(worktreeId: string) {
  return ['A', 'B'].map((id) => ({
    id,
    worktreeId,
    tabOrder: [],
    activeTabId: null,
    recentTabIds: []
  }))
}
function select(worktreeId = WT, host = 'local') {
  useAppStore.setState({
    activeWorktreeId: worktreeId,
    activeWorkspaceExecutionHostId: host
  } as any)
}
function setup(name: string) {
  scenario = name
  requests = []
  opened = []
  baseCalls = []
  compareCalls = []
  settingsWrites = []
  clearRuntimeCompatibilityCache()
  original.setup?.()
  const baseStore = original.store!
  const localRepo = { ...baseStore.repos![0], executionHostId: 'local' }
  const localTree = { ...baseStore.worktreesByRepo!['changes-repo'][0], hostId: 'local' }
  const records: any = { 'changes-repo': [localTree] }
  const repos: any[] = [localRepo]
  if (name === 'workspaceIsolation') {
    repos.push({ ...localRepo, id: 'other-repo' })
    records['other-repo'] = [{ ...localTree, id: OTHER, repoId: 'other-repo' }]
  }
  if (name === 'hostIsolation') {
    repos.push({ ...localRepo, executionHostId: HOST })
    records['changes-repo'].push({ ...localTree, hostId: HOST, runtimeOwnerEnvironmentId: ENV })
  }
  useAppStore.setState({
    ...baseStore,
    repos,
    worktreesByRepo: records,
    detectedWorktreesByRepo: {},
    activeWorktreeId: WT,
    activeWorkspaceExecutionHostId: 'local',
    openFiles: [],
    activeFileId: null,
    activeTabType: 'editor',
    unifiedTabsByWorktree: { [WT]: [], [OTHER]: [] },
    groupsByWorktree: { [WT]: groups(WT), [OTHER]: groups(OTHER) },
    activeGroupIdByWorktree: { [WT]: 'A', [OTHER]: 'A' },
    layoutByWorktree: Object.fromEntries(
      [WT, OTHER].map((id) => [
        id,
        {
          type: 'split',
          direction: 'horizontal',
          ratio: 0.5,
          first: { type: 'leaf', groupId: 'A' },
          second: { type: 'leaf', groupId: 'B' }
        }
      ])
    ),
    gitStatusByWorktree: {},
    gitBranchCompareSummaryByWorktree: {},
    gitBranchChangesByWorktree: {},
    gitBranchCompareRequestKeyByWorktree: {},
    runtimeEnvironments:
      name === 'hostIsolation'
        ? [
            {
              id: ENV,
              name: 'Review server',
              source: 'manual',
              createdAt: 1,
              updatedAt: 1,
              lastUsedAt: null,
              runtimeId: null,
              preferredEndpointId: 'default',
              endpoints: []
            }
          ]
        : [],
    runtimeEnvironmentCatalogHydrated: true,
    removedRuntimeEnvironmentIds: new Set()
  } as any)
  Reflect.set(window.api, 'git', {
    ...window.api.git,
    status: ({ worktreePath, connectionId }: any) => {
      check(!connectionId, 'A supported local read must not dial SSH')
      return readStatus('local', worktreePath)
    },
    branchCompare: ({ baseRef, connectionId }: any) => {
      check(!connectionId, 'A local comparison must not dial SSH')
      return Promise.resolve(compare('local', baseRef))
    }
  })
  Reflect.set(window.api, 'repos', {
    ...window.api.repos,
    getBaseRefDefault: ({ repoId, hostId }: any) => Promise.resolve(readBase(hostId, repoId))
  })
  Reflect.set(window.api, 'runtimeEnvironments', {
    ...window.api.runtimeEnvironments,
    call: async ({ selector, method, params }: any) => {
      check(selector === ENV, 'All remote reads must use the captured server')
      if (method === 'status.get')
        return {
          ok: true,
          result: {
            protocolVersion: RUNTIME_PROTOCOL_VERSION,
            minCompatibleMobileVersion: MIN_COMPATIBLE_RUNTIME_CLIENT_VERSION,
            runtimeProtocolVersion: RUNTIME_PROTOCOL_VERSION,
            minCompatibleRuntimeClientVersion: MIN_COMPATIBLE_RUNTIME_CLIENT_VERSION,
            capabilities: []
          }
        }
      if (method === 'git.status') {
        equal(params.worktree, `id:${WT}`, 'Remote worktree selector')
        return { ok: true, result: await readStatus(HOST, '/fixture/review-workspace') }
      }
      if (method === 'repo.baseRefDefault') {
        equal(params.repo, 'changes-repo', 'Remote repository selector')
        return { ok: true, result: readBase(HOST, params.repo) }
      }
      if (method === 'git.branchCompare') {
        equal(params.worktree, `id:${WT}`, 'Remote comparison selector')
        return { ok: true, result: compare(HOST, params.baseRef) }
      }
      throw new Error(`Unexpected runtime method ${method}`)
    }
  })
  Reflect.set(window.api, 'settings', {
    ...window.api.settings,
    set: async (updates: any) => {
      settingsWrites.push(structuredClone(updates))
      return { ...useAppStore.getState().settings, ...updates }
    }
  })
}
function start(target?: string) {
  opened.push(openWorkspaceChanges(useAppStore.getState().activeWorktreeId!, target))
}
function Review() {
  const files = useAppStore((s) => s.openFiles)
  const tabs = useAppStore((s) => s.unifiedTabsByWorktree)
  return (
    <div className="bg-background text-foreground">
      <h1 className="mb-3 text-base font-semibold">
        Changes request ownership: {scenario} / {mode}
      </h1>
      <div className="mb-3 flex gap-2">
        <button data-review="default" onClick={() => start()} className="rounded border p-2">
          Open changes
        </button>
        <button data-review="A" onClick={() => start('A')} className="rounded border p-2">
          Open in A
        </button>
        <button data-review="B" onClick={() => start('B')} className="rounded border p-2">
          Open in B
        </button>
        <button
          data-review="focusB"
          onClick={() => useAppStore.getState().focusGroup(WT, 'B')}
          className="rounded border p-2"
        >
          Focus B
        </button>
      </div>
      {original.render()}
      <pre className="overflow-auto rounded border p-3 text-xs" data-receipt>
        {JSON.stringify(
          files.map((file) => ({
            label: file.relativePath,
            worktree: file.worktreeId,
            owner: file.operationProvenance?.generation.route,
            pending: file.uncommittedEntriesSnapshot?.map((item) => item.path),
            committed: file.branchEntriesSnapshot?.map((item) => item.path),
            groups: Object.values(tabs)
              .flat()
              .filter((tab) => tab.entityId === file.id)
              .map((tab) => tab.groupId)
          })),
          null,
          2
        )}
      </pre>
    </div>
  )
}
function click(frame: HTMLElement, key: string) {
  const button = frame.querySelector<HTMLButtonElement>(`[data-review="${key}"]`)
  check(button, `Missing action ${key}`)
  button.click()
}
function snapshot(worktreeId = WT, host?: string) {
  const matches = useAppStore
    .getState()
    .openFiles.filter(
      (file) =>
        file.worktreeId === worktreeId &&
        (!host || file.operationProvenance?.generation.route.executionHostId === host)
    )
  check(
    matches.length === 1,
    `Expected one real combined snapshot for ${worktreeId}/${host}: ${JSON.stringify(matches)}`
  )
  return matches[0]
}
function verifySnapshot(path: string, worktreeId = WT, host?: string) {
  const file = snapshot(worktreeId, host)
  equal(
    file.uncommittedEntriesSnapshot?.map((item) => item.path),
    path ? [path] : [],
    'Frozen pending paths'
  )
  if (scenario === 'localNoBase') {
    equal(
      file.diffSource,
      'combined-uncommitted',
      'Unknown local base stays explicitly uncommitted'
    )
    equal(file.relativePath, 'Uncommitted Changes', 'Unknown local base title')
    check(!file.branchCompare, 'No fabricated branch comparison')
  } else {
    equal(file.diffSource, 'combined-all', 'Branch plus working tree scope')
    equal(
      file.branchEntriesSnapshot?.map((item) => item.path),
      ['src/committed.ts'],
      'Committed branch paths'
    )
    equal(file.branchCompare?.baseRef, 'main', 'Resolved comparison base')
  }
  return file
}
async function customizer(frame: HTMLElement) {
  await original.interact?.(frame)
  const doc = frame.ownerDocument
  const row = () =>
    [...doc.querySelectorAll<HTMLElement>('[role="menuitemcheckbox"]')].find((node) =>
      node.textContent?.includes('View all changes')
    )
  const trigger = doc.querySelector<HTMLElement>('[aria-label^="New tab actions."]')
  check(trigger, 'Actual create row must expose its customizer')
  trigger.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }))
  trigger.click()
  await until(() => Boolean(row()), 'Actual customizer item')
  check(row()?.getAttribute('aria-checked') === 'true', 'All changes starts shown')
  row()!.click()
  await until(
    () =>
      row()?.getAttribute('aria-checked') === 'false' &&
      useAppStore.getState().settings?.newTabMenuLayout?.hidden.includes('all-changes') === true,
    'Persist hide'
  )
  check(
    !doc.querySelector('[data-create-row-item="all-changes"]'),
    'Hidden action disappears from icon row'
  )
  row()!.click()
  await until(
    () =>
      row()?.getAttribute('aria-checked') === 'true' &&
      useAppStore.getState().settings?.newTabMenuLayout?.hidden.includes('all-changes') === false,
    'Persist show'
  )
  const oldOrder = [...(useAppStore.getState().settings?.newTabMenuLayout?.order ?? [])]
  const oldIndex = oldOrder.indexOf('all-changes')
  check(oldIndex > 0, 'A preceding action exists for a real reorder')
  row()!.focus()
  row()!.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'ArrowUp', altKey: true, bubbles: true })
  )
  await until(
    () =>
      useAppStore.getState().settings?.newTabMenuLayout?.order.indexOf('all-changes') ===
      oldIndex - 1,
    'Persist reorder'
  )
  check(
    settingsWrites.length >= 3,
    'Hide/show/reorder crossed the real settings persistence boundary'
  )
  const action = doc.querySelector<HTMLButtonElement>('[data-create-row-item="all-changes"]')
  check(action, 'Shown action must return to the actual + menu')
  action.click()
  await until(() => useAppStore.getState().openFiles.length === 1, 'Actual menu opens combined tab')
  verifySnapshot('src/fresh.ts')
}
async function exercise(frame: HTMLElement, name: string) {
  if (name === 'customizer') {
    await customizer(frame)
    return
  }
  check(gitGraphScope(WT)?.route.executionHostId === 'local', 'Initial real owner route')
  click(
    frame,
    name === 'explicitGroup'
      ? 'B'
      : name === 'superseded' || name === 'abaReplacement'
        ? 'A'
        : 'default'
  )
  await until(() => requests.length === 1, 'First real status request')
  if (name === 'capturedGroup' || name === 'explicitGroup') {
    if (name === 'capturedGroup') click(frame, 'focusB')
    check(
      useAppStore.getState().activeGroupIdByWorktree[WT] === (name === 'capturedGroup' ? 'B' : 'A'),
      'Actual group focus changed while pending'
    )
    requests[0].resolve(status())
    await opened[0]
    const file = verifySnapshot('src/fresh.ts')
    const groups = useAppStore
      .getState()
      .unifiedTabsByWorktree[WT].filter((tab) => tab.entityId === file.id)
      .map((tab) => tab.groupId)
    equal(groups, [name === 'capturedGroup' ? 'A' : 'B'], 'Captured/default pane placement')
  } else if (name === 'superseded') {
    click(frame, 'B')
    await until(() => requests.length === 2, 'Second pane starts independent status')
    requests[1].resolve(status('src/new-file.ts'))
    await opened[1]
    const newer = JSON.stringify(verifySnapshot('src/new-file.ts'))
    requests[0].resolve(status(''))
    await opened[0]
    verifySnapshot('src/new-file.ts')
    equal(
      useAppStore.getState().gitStatusByWorktree[WT].map((item) => item.path),
      ['src/new-file.ts'],
      'Published status remains newest'
    )
    equal(
      JSON.stringify(snapshot()),
      newer,
      'Older same-HEAD request cannot mutate frozen snapshot'
    )
  } else if (name === 'abaReplacement') {
    click(frame, 'B')
    await until(() => requests.length === 2, 'B starts while old A remains pending')
    click(frame, 'A')
    await paint()
    const verifyLatestA = () => {
      const file = snapshot()
      equal(
        {
          pending: file.uncommittedEntriesSnapshot?.map((item) => item.path),
          groups: useAppStore
            .getState()
            .unifiedTabsByWorktree[WT].filter((tab) => tab.entityId === file.id)
            .map((tab) => tab.groupId),
          committed: file.branchEntriesSnapshot?.map((item) => item.path)
        },
        {
          pending: ['src/replacement-a.ts'],
          groups: ['A'],
          committed: ['src/committed.ts']
        },
        'Latest A-B-A request owns snapshot and pane'
      )
    }
    if (requests.length === 2) {
      // Drain the original implementation's two reads and observe its actual wrong final pane.
      requests[0].resolve(status('src/stale-a.ts'))
      await opened[0]
      requests[1].resolve(status('src/pane-b.ts'))
      await opened[1]
      await opened[2]
      verifyLatestA()
      throw new Error('A replacement request was not started')
    }
    equal(requests.length, 3, 'Returning to A starts one replacement')
    requests[0].resolve(status('src/stale-a.ts'))
    await opened[0]
    equal(useAppStore.getState().openFiles.length, 0, 'Old A cleanup cannot publish a snapshot')
    click(frame, 'A')
    await paint()
    equal(requests.length, 3, 'Old A cleanup preserves the replacement A pending slot')
    await opened[3]
    requests[2].resolve(status('src/replacement-a.ts'))
    await opened[2]
    verifyLatestA()
    const replacement = JSON.stringify(snapshot())
    requests[1].resolve(status('src/pane-b.ts'))
    await opened[1]
    verifyLatestA()
    equal(JSON.stringify(snapshot()), replacement, 'Late B cannot rewrite replacement A')
    equal(
      useAppStore.getState().gitStatusByWorktree[WT].map((item) => item.path),
      ['src/replacement-a.ts'],
      'Replacement A owns the published status'
    )
  } else if (name === 'samePane') {
    click(frame, 'default')
    await opened[1]
    equal(requests.length, 1, 'Duplicate same-owner same-resolved-pane is coalesced')
    requests[0].resolve(status())
    await opened[0]
    verifySnapshot('src/fresh.ts')
  } else if (name === 'workspaceIsolation' || name === 'hostIsolation') {
    const remote = name === 'hostIsolation'
    select(remote ? WT : OTHER, remote ? HOST : 'local')
    check(
      gitGraphScope(remote ? WT : OTHER)?.route.executionHostId === (remote ? HOST : 'local'),
      'Second exact owner route'
    )
    click(frame, 'B')
    await until(() => requests.length === 2, 'Second owner starts a distinct read')
    requests[1].resolve(status('src/second-owner.ts'))
    await opened[1]
    const second = JSON.stringify(
      verifySnapshot('src/second-owner.ts', remote ? WT : OTHER, remote ? HOST : 'local')
    )
    select()
    requests[0].resolve(status('src/first-owner.ts'))
    await opened[0]
    verifySnapshot('src/first-owner.ts', WT, 'local')
    equal(
      JSON.stringify(snapshot(remote ? WT : OTHER, remote ? HOST : 'local')),
      second,
      'Another owner cannot supersede or rewrite the completed owner'
    )
    equal(useAppStore.getState().openFiles.length, 2, 'Both independently owned snapshots survive')
    if (remote) {
      equal(
        requests.map((request) => request.host),
        ['local', HOST],
        'Status uses distinct execution hosts'
      )
      equal(
        baseCalls.map((call) => call.host),
        [HOST, 'local'],
        'Remote default base stays on its runtime'
      )
      equal(
        compareCalls.map((call) => call.host),
        [HOST, 'local'],
        'Remote committed comparison stays on its runtime'
      )
    }
  } else if (name === 'localNoBase') {
    requests[0].resolve(status())
    await opened[0]
    verifySnapshot('src/fresh.ts')
    equal(compareCalls, [], 'No compare is fabricated without a local base')
  }
  await paint()
  equal(
    baseCalls.length,
    name === 'abaReplacement'
      ? 3
      : name === 'workspaceIsolation' || name === 'hostIsolation' || name === 'superseded'
        ? 2
        : 1,
    'Expected complete read count'
  )
}
function fixture(name: string) {
  return defineFixture({
    width: 760,
    setup: () => setup(name),
    render: () => <Review />,
    interact: (frame) => {
      const run = interactions.get(frame) ?? exercise(frame, name)
      interactions.set(frame, run)
      return run
    }
  })
}
export const capturedGroup = fixture('capturedGroup')
export const explicitGroup = fixture('explicitGroup')
export const superseded = fixture('superseded')
export const samePane = fixture('samePane')
export const workspaceIsolation = fixture('workspaceIsolation')
export const hostIsolation = fixture('hostIsolation')
export const localNoBase = fixture('localNoBase')
export const customizerControls = fixture('customizer')

export const abaReplacement = fixture('abaReplacement')
