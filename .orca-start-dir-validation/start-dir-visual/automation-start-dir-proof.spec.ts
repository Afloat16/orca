import { execFile, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { delimiter, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { expect, type Page } from '@stablyai/playwright-test'
import { test } from '../desktop/electron-fixtures/orca-app'
import { waitForSessionReady, waitForActiveWorktree } from '../desktop/renderer-probes/store'
import { getTerminalContent } from '../terminal/layout/terminal-pane-identity'
import { dismissSetupScriptPrompts } from '../workspaces/sidebar/sidebar-setup-prompt'

const execFileAsync = promisify(execFile)
const proof = resolve(process.env.ORCA_START_DIR_VALIDATION!, 'start-dir-visual')
const phase = process.env.ORCA_START_DIR_PROOF_PHASE ?? 'fixed'
const evidence = join(proof, 'evidence', phase)
mkdirSync(evidence, { recursive: true })
const wrapper = join(proof, 'bin/claude')
const launchLog = join(proof, 'launches.jsonl')

type Run = {
  id: string
  automationId: string
  workspaceId: string
  status: string
  chatSessionId?: string
  terminalSessionId?: string
  startDir?: string | null
  launchDirectory?: string
  error?: string
}
type Automation = { id: string; startDir?: string | null; setupTrustHash?: string }
type Probe = { kind: string; native: boolean; pid: number; args: string[]; cwd: string; mcpCwd: string }

test.use({
  minimumSeededWorktreeCount: 1,
  launchEnv: { PATH: `${join(proof, 'bin')}${delimiter}${process.env.PATH ?? ''}` }
})

async function rpc<T>(page: Page, method: string, params: Record<string, unknown>): Promise<T> {
  const reply = await page.evaluate(async ({ method, params }) => {
    return window.api.runtime.call({ method, params })
  }, { method, params })
  appendFileSync(join(evidence, 'rpc.jsonl'), `${JSON.stringify({ method, params, reply })}\n`)
  if (!reply.ok) throw new Error(`${method}: ${JSON.stringify(reply)}`)
  return reply.result as T
}

function probes(): Probe[] {
  return readFileSync(launchLog, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line))
    .filter((row) => row.kind === 'cwd-proof')
}

function chatProbes(): Probe[] {
  return probes().filter((row) => row.native && row.args.some((arg) => arg.startsWith('--session-id=') || arg.startsWith('--resume=')))
}

async function start(page: Page, id: string, complete = true): Promise<Run> {
  const first = await rpc<{ run: Run }>(page, 'automation.runNow', { id })
  let current = first.run
  try {
    await expect.poll(async () => {
    current = (await rpc<{ run: Run }>(page, 'automation.runs', {
      automationId: id, runId: first.run.id
    })).run
    if (current.status === 'dispatch_failed' || current.status.startsWith('skipped_')) {
      throw new Error(`Automation failed: ${JSON.stringify(current)}`)
    }
    return current.status === 'completed' || (!complete && current.status === 'dispatched')
    }, { timeout: 60_000 }).toBe(true)
  } catch (error) {
    if (current.chatSessionId) {
      const history = await rpc(page, 'agentSession.history', {
        sessionId: current.chatSessionId, direction: 'tail', limit: 100
      }).catch((historyError) => String(historyError))
      writeFileSync(join(evidence, 'failed-chat-history.json'), JSON.stringify({ current, history }, null, 2))
    }
    throw error
  }
  return current
}

async function activate(page: Page, run: Run): Promise<void> {
  let tabId = ''
  await expect.poll(async () => {
    tabId = await page.evaluate(({ workspaceId, chatSessionId, terminalSessionId }) => {
      const tabs = window.__store!.getState().unifiedTabsByWorktree[workspaceId] ?? []
      return tabs.find((tab) => tab.entityId === (chatSessionId ?? terminalSessionId))?.id ?? ''
    }, run)
    return tabId
  }, { timeout: 25_000 }).not.toBe('')
  await page.evaluate(({ workspaceId, tabId }) => {
    const state = window.__store!.getState()
    state.setActiveView('terminal')
    state.setActiveWorktree(workspaceId)
    state.activateTab(tabId, { worktreeId: workspaceId })
  }, { workspaceId: run.workspaceId, tabId })
}

test('starts automation agents and their MCP child in the selected subfolder', async ({ orcaPage, electronApp, seededRepoPath }) => {
  test.setTimeout(240_000)
  await orcaPage.setViewportSize({ width: 1280, height: 900 })
  await waitForSessionReady(orcaPage)
  await waitForActiveWorktree(orcaPage)
  await dismissSetupScriptPrompts(orcaPage)
  const repoPath = resolve(seededRepoPath)
  for (const folder of ['packages/app', 'packages/lib']) {
    mkdirSync(join(repoPath, folder), { recursive: true })
    writeFileSync(join(repoPath, folder, 'README.md'), `# ${folder}\nDisposable start-directory fixture.\n`)
  }
  const setup = 'sleep 1\nmkdir -p generated/app\nprintf ready > generated/app/setup-completed.txt'
  writeFileSync(join(repoPath, 'orca.yaml'), `setupAgentStartupPolicy: wait-for-setup\nscripts:\n  setup: |\n${setup.split('\n').map((line) => `    ${line}`).join('\n')}\n`)
  execFileSync('git', ['add', 'packages', 'orca.yaml'], { cwd: repoPath })
  execFileSync('git', ['-c', 'user.name=E2E Test', '-c', 'user.email=e2e@test.local', 'commit', '-m', 'Seed automation start directory fixture'], { cwd: repoPath })
  const target = await orcaPage.evaluate(async ({ repoPath, wrapper }) => {
    const state = window.__store!.getState()
    await state.updateSettings({
      nativeChatProviders: { claude: true, codex: true },
      defaultTuiAgent: 'claude',
      claudeCodeThemeSyncOffer: 'settled',
      agentCmdOverrides: { claude: wrapper },
      agentDefaultArgs: { claude: '' }
    })
    const repo = state.repos.find((row) => row.path === repoPath)
    const workspace = Object.values(state.worktreesByRepo).flat().find((row) => row.path === repoPath)
    if (!repo || !workspace) throw new Error('Seeded primary workspace missing')
    return { repo: `id:${repo.id}`, workspace: `id:${workspace.id}` }
  }, { repoPath, wrapper })
  const base = {
    name: 'Subproject review', prompt: 'Report the agent and local MCP server start directories.',
    agentId: 'claude', workspaceMode: 'existing', workspace: target.workspace,
    rrule: 'FREQ=DAILY;BYHOUR=9;BYMINUTE=0', dtstart: Date.parse('2099-01-01T09:00:00Z'),
    timezone: 'UTC', enabled: false, reuseSession: true,
    launchSetupPatch: { surface: 'chat' }
  }
  const created = (await rpc<{ automation: Automation }>(orcaPage, 'automation.create', {
    ...base, startDir: 'packages/app'
  })).automation
  const initial = await start(orcaPage, created.id)
  const expected = phase === 'baseline' ? repoPath : join(repoPath, 'packages/app')
  expect(chatProbes().at(-1)).toMatchObject({ cwd: expected, mcpCwd: expected })
  await activate(orcaPage, initial)
  await dismissSetupScriptPrompts(orcaPage)
  await expect(orcaPage.getByText('Agent start directory:', { exact: false }).last()).toBeVisible()
  await expect(orcaPage.getByText(expected, { exact: true }).first()).toBeVisible()
  await orcaPage.screenshot({ path: join(evidence, 'chat-start-directory.png'), fullPage: false })
  const report: Record<string, unknown> = { phase, viewport: { width: 1280, height: 900 }, initial, probes: probes() }
  writeFileSync(join(evidence, 'report.json'), JSON.stringify(report, null, 2))
  if (phase === 'baseline') {
    expect(created.startDir).toBeUndefined()
    return
  }
  expect(created.startDir).toBe('packages/app')
  const reused = await start(orcaPage, created.id)
  expect(reused.chatSessionId).toBe(initial.chatSessionId)
  const userData = await electronApp.evaluate(({ app }) => app.getPath('userData'))
  const cli = async (args: string[]) => {
    const result = await execFileAsync(process.execPath, [join(process.cwd(), 'out/cli/index.js'), ...args, '--json'], {
      cwd: repoPath,
      env: { ...process.env, ORCA_USER_DATA_PATH: userData },
      encoding: 'utf8', timeout: 45_000, maxBuffer: 8 * 1024 * 1024
    })
    const reply = JSON.parse(result.stdout)
    if (!reply.ok) throw new Error(`CLI: ${result.stdout}`)
    return reply.result
  }
  await cli(['automations', 'edit', created.id, '--start-dir', 'packages/lib'])
  const changed = await start(orcaPage, created.id)
  expect(changed.chatSessionId).not.toBe(initial.chatSessionId)
  expect(chatProbes().at(-1)).toMatchObject({
    cwd: join(repoPath, 'packages/lib'), mcpCwd: join(repoPath, 'packages/lib')
  })
  await cli(['automations', 'edit', created.id, '--start-dir='])
  const cleared = await start(orcaPage, created.id)
  expect(cleared.chatSessionId).not.toBe(changed.chatSessionId)
  expect(chatProbes().at(-1)).toMatchObject({ cwd: repoPath, mcpCwd: repoPath })
  const terminal = (await cli([
    'automations', 'create', '--name', 'Setup subproject', '--trigger', 'daily',
    '--prompt', 'Report the start directory.', '--provider', 'claude', '--repo', target.repo,
    '--workspace-mode', 'new-per-run', '--setup', 'run', '--start-dir', 'generated/app', '--disabled'
  ])).automation as Automation
  const setupHash = createHash('sha256').update(setup).digest('hex')
  await rpc(orcaPage, 'automation.update', { id: terminal.id, updates: {
    setupTrustHash: setupHash, launchSetupPatch: { surface: 'terminal' }
  } })
  const setupRun = await start(orcaPage, terminal.id, false)
  const terminalProbe = probes().filter((row) => !row.native).at(-1)
  expect(terminalProbe).toBeDefined()
  expect(terminalProbe!.cwd.endsWith('/generated/app')).toBe(true)
  expect(terminalProbe!.mcpCwd).toBe(terminalProbe!.cwd)
  expect(readFileSync(join(terminalProbe!.cwd, 'setup-completed.txt'), 'utf8')).toBe('ready')
  expect(setupRun.launchDirectory).toBe(terminalProbe!.cwd)
  await activate(orcaPage, setupRun)
  await dismissSetupScriptPrompts(orcaPage)
  await expect.poll(() => getTerminalContent(orcaPage), { timeout: 20_000 }).toContain('Local MCP server directory:')
  await orcaPage.screenshot({ path: join(evidence, 'terminal-setup-start-directory.png'), fullPage: false })
  const missing = (await rpc<{ automation: Automation }>(orcaPage, 'automation.create', {
    ...base, name: 'Missing folder refusal', reuseSession: false,
    launchSetupPatch: { surface: 'terminal' }, startDir: 'missing/app'
  })).automation
  const count = probes().length
  let failed = (await rpc<{ run: Run }>(orcaPage, 'automation.runNow', { id: missing.id })).run
  await expect.poll(async () => {
    failed = (await rpc<{ run: Run }>(orcaPage, 'automation.runs', { automationId: missing.id, runId: failed.id })).run
    return failed.status
  }, { timeout: 30_000 }).toBe('dispatch_failed')
  expect(probes()).toHaveLength(count)
  report.reused = reused
  report.changed = changed
  report.cleared = cleared
  report.setupRun = setupRun
  report.missingFolder = failed
  report.probes = probes()
  report.setupScript = setup
  report.setupHash = setupHash
  writeFileSync(join(evidence, 'report.json'), JSON.stringify(report, null, 2))
})
