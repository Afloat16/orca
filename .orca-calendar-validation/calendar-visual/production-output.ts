import assert from 'node:assert/strict'
import { suggestCalendarTime } from '@orca-fixture/calendar'
import { formatCalendarSuggest } from '@orca-fixture/calendar-format'

async function main() {
  const api = {
    email: 'owner@example.test',
    get: async () => { throw new Error('Unexpected Google read') },
    find: async (_service, url, read) => {
      assert.ok(url.endsWith('/calendarList/primary'))
      return read({ id: 'primary', timeZone: 'UTC' })
    },
    send: async (_service, request, read) => {
      assert.equal(request.url, 'https://www.googleapis.com/calendar/v3/freeBusy')
      const parsed = read({ calendars: {
        primary: { busy: [] },
        'sam@example.test': { errors: [{}] }
      } })
      assert.notEqual(parsed, null)
      return parsed
    },
    bytes: async () => { throw new Error('Unexpected Google download') }
  }
  const view = await suggestCalendarTime(api, {
    with: ['sam@example.test'], duration: '30m', now: Date.parse('2026-11-03T09:00:00Z'),
    to: '2026-11-03T17:00:00Z'
  })
  console.log(JSON.stringify({ unknown: view.unknown, slots: view.slots, output: formatCalendarSuggest(view) }))
}
main().catch(error => { console.error(error); process.exitCode = 1 })
