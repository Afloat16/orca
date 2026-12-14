import { expect, it } from 'vitest'
import { AutomationCreate, AutomationUpdateFields } from './automation-params'

it('keeps a portable workspace-relative start folder through create and edit', () => {
  const create = {
    name: 'App review',
    prompt: 'Review the app',
    agentId: 'claude',
    workspaceMode: 'new_per_run',
    repo: 'monorepo',
    rrule: 'FREQ=DAILY',
    dtstart: 1
  }
  expect(
    AutomationCreate.parse({ ...create, startDir: String.raw`.\packages\app\.` })
  ).toMatchObject({
    startDir: 'packages/app'
  })
  expect(AutomationUpdateFields.parse({ startDir: null })).toEqual({ startDir: null })
  expect(AutomationUpdateFields.parse({ startDir: '.' })).toEqual({ startDir: '.' })
  for (const startDir of [
    '/app',
    String.raw`C:\app`,
    'C:app',
    '../app',
    'packages/../app',
    'a\0b'
  ]) {
    expect(AutomationCreate.safeParse({ ...create, startDir }).success).toBe(false)
    expect(AutomationUpdateFields.safeParse({ startDir }).success).toBe(false)
  }
})
