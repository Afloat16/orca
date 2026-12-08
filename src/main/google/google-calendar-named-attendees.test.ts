import { expect, it } from 'vitest'
import type { GoogleApi } from './google-api-client'
import { suggestCalendarTime } from './google-calendar-free-time'

it('checks the mailbox in a named attendee and removes the named account itself', async () => {
  const api: GoogleApi = {
    email: 'owner@example.test',
    find: async (_service, _url, read) => read({ id: 'primary', timeZone: 'UTC' }),
    get: async () => {
      throw new Error('Unexpected collection read')
    },
    send: async (_service, _write, read) => {
      const value = read({
        calendars: {
          primary: { busy: [] },
          'sam@example.test': {
            busy: [{ start: '2026-12-08T09:00:00Z', end: '2026-12-08T11:00:00Z' }]
          }
        }
      })
      if (value === null) {
        throw new Error('Invalid free/busy fixture')
      }
      return value
    },
    bytes: async () => {
      throw new Error('Unexpected download')
    }
  }
  const result = await suggestCalendarTime(api, {
    with: ['"Lee, Sam" <SAM@example.test>', 'sam@example.test', 'Owner <owner@example.test>'],
    duration: '30m',
    now: Date.parse('2026-12-08T09:00:00Z')
  })
  expect(result.people).toEqual(['sam@example.test'])
  expect(result.unknown).toEqual([])
  expect(result.slots[0]).toEqual({
    start: '2026-12-08T11:00:00.000Z',
    end: '2026-12-08T11:30:00.000Z'
  })
})
