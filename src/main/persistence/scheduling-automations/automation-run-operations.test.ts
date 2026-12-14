import { expect, it } from 'vitest'
import type { Automation } from '../../../shared/automations/automation-definition'
import { getDefaultPersistedState } from '../../../shared/orca-profiles/constants'
import {
  createAutomationRun,
  updateAutomationRun,
  type AutomationRunOperations
} from './automation-run-operations'

const slot = Date.parse('2026-11-30T09:30:00Z')

const automation: Automation = {
  id: 'a1',
  name: 'Every half hour',
  prompt: 'Check',
  precheck: null,
  agentId: 'claude',
  projectId: 'r1',
  executionTargetType: 'local',
  executionTargetId: 'local',
  schedulerOwner: 'local_host_service',
  workspaceMode: 'existing',
  workspaceId: 'r1::wt1',
  baseBranch: null,
  reuseSession: false,
  rrule: '*/30 * * * *',
  dtstart: slot,
  timezone: 'UTC',
  timezoneExplicit: true,
  enabled: true,
  nextRunAt: slot,
  missedRunPolicy: 'run_once_within_grace',
  missedRunGraceMinutes: 720,
  createdAt: slot,
  updatedAt: slot
}

it('keeps a scheduled run distinct from a Run Now row at the same timestamp', () => {
  const operations: AutomationRunOperations = {
    state: getDefaultPersistedState('/home/test'),
    flush: () => {},
    recordManualRun: () => {},
    getWorkspaceDisplayName: () => null
  }

  const manual = createAutomationRun(operations, automation, slot, 'manual')
  const scheduled = createAutomationRun(operations, automation, slot, 'scheduled')

  expect(scheduled.id).not.toBe(manual.id)
  expect(scheduled.trigger).toBe('scheduled')
  expect(createAutomationRun(operations, automation, slot, 'scheduled').id).toBe(scheduled.id)
})

it('pins the dispatch start folder across later run updates', () => {
  const operations: AutomationRunOperations = {
    state: getDefaultPersistedState('/home/test'),
    flush: () => {},
    recordManualRun: () => {},
    getWorkspaceDisplayName: () => null
  }
  const run = createAutomationRun(operations, automation, slot)
  const dispatching = updateAutomationRun(operations, {
    runId: run.id,
    status: 'dispatching',
    startDir: 'packages/app'
  })
  expect(dispatching.startDir).toBe('packages/app')
  updateAutomationRun(operations, {
    runId: run.id,
    status: 'dispatched',
    launchDirectory: '/repo/packages/app'
  })
  const completed = updateAutomationRun(operations, {
    runId: run.id,
    status: 'completed',
    startDir: null,
    launchDirectory: '/repo/packages/other'
  })
  expect(completed.startDir).toBe('packages/app')
  expect(completed.launchDirectory).toBe('/repo/packages/app')
  expect(operations.state.automationRuns?.[0]).toMatchObject({
    startDir: 'packages/app',
    launchDirectory: '/repo/packages/app'
  })
})
