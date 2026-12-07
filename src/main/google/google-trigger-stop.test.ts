import { expect, it } from 'vitest'
import type { AutomationRunEvent } from '../../shared/automation-event-triggers'
import type { GoogleApi } from './google-api-client'
import { GoogleTriggerChecker, type GoogleTriggerCheckerDeps } from './google-trigger-checker'
import type { GoogleTriggerState } from './google-trigger-state'

it('leaves in-flight mail undelivered and retryable when the checker stops', async () => {
  const now = Date.parse('2026-12-07T12:00:00Z')
  const account = 'owner@example.test'
  let entered!: () => void
  let release!: () => void
  const reading = new Promise<void>((resolve) => {
    entered = resolve
  })
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  let state: GoogleTriggerState = {
    accounts: { [account]: { historyId: 'before' } },
    listeners: { [`bot ${account}`]: now - 60_000 }
  }
  const delivered: AutomationRunEvent[] = []
  const api: GoogleApi = {
    email: account,
    find: async (_service, url, read) => {
      if (new URL(url).pathname.endsWith('/history')) {
        return read({
          historyId: 'after',
          history: [{ messagesAdded: [{ message: { id: 'mail', threadId: 'thread' } }] }]
        })
      }
      entered()
      await released
      return read({
        id: 'mail',
        threadId: 'thread',
        internalDate: String(now),
        labelIds: ['INBOX']
      })
    },
    get: async () => {
      throw new Error('Unexpected GET')
    },
    send: async () => {
      throw new Error('Unexpected write')
    },
    bytes: async () => {
      throw new Error('Unexpected bytes')
    }
  }
  const deps: GoogleTriggerCheckerDeps = {
    automations: () => [
      {
        id: 'auto',
        enabled: true,
        bot: { botId: 'bot', runsIn: 'new', resultsTo: 'chat' },
        on: [{ id: 'rule', source: 'gmail', event: 'new_email', account }]
      }
    ],
    bots: () => [{ id: 'bot', google: true }],
    accounts: () => [account],
    defaultAccount: async () => ({ email: account }),
    api: () => api,
    runForEvent: async (_id, event) => {
      delivered.push(event)
    },
    readState: () => state,
    writeState: (next) => {
      state = next
    },
    now: () => now,
    tickMs: 60_000
  }
  const checker = new GoogleTriggerChecker(deps)
  const tick = checker.tick()
  await reading
  checker.stop()
  release()
  await tick
  expect(delivered).toEqual([])
  expect(state.accounts[account]?.historyId).toBe('before')

  const restarted = new GoogleTriggerChecker(deps)
  await restarted.tick()
  expect(delivered.map((event) => event.key)).toEqual(['gmail:owner@example.test:mail'])
  expect(state.accounts[account]?.historyId).toBe('after')
  restarted.stop()
})
