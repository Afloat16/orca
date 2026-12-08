import { expect, it } from 'vitest'
import type { GoogleApi } from './google-api-client'
import { getCalendarEvent } from './google-calendar-read'

it('treats ordinary and recurring cancelled tombstones as unavailable while retaining confirmed events', async () => {
  const events: Record<string, unknown> = {
    deleted: { id: 'deleted', status: 'cancelled' },
    series_deleted: {
      id: 'series_deleted',
      status: 'cancelled',
      recurringEventId: 'series',
      originalStartTime: { dateTime: '2026-12-08T09:00:00Z' }
    },
    series_confirmed: {
      id: 'series_confirmed',
      status: 'confirmed',
      recurringEventId: 'series',
      summary: 'Planning',
      start: { dateTime: '2026-12-09T09:00:00Z' },
      end: { dateTime: '2026-12-09T09:30:00Z' },
      description: 'Review the next release.'
    }
  }
  const unexpected = () => Promise.reject(new Error('Unexpected Google call'))
  const api: GoogleApi = {
    email: 'owner@example.test',
    get: unexpected,
    bytes: unexpected,
    send: unexpected,
    find: async (_service, url, read) => {
      const path = new URL(url).pathname
      const body = path.endsWith('/calendarList/primary')
        ? { id: 'primary', summary: 'Work', timeZone: 'UTC' }
        : events[path.split('/').at(-1) ?? '']
      if (!body) {
        throw new Error(`Unexpected Google URL: ${url}`)
      }
      return read(body)
    }
  }

  for (const ref of ['deleted', 'series_deleted']) {
    await expect(getCalendarEvent(api, { ref, now: 1_800_000_000_000 })).rejects.toThrow(
      'There is no such event on Work.'
    )
  }
  expect(await getCalendarEvent(api, { ref: 'series_confirmed', now: 1_800_000_000_000 })).toEqual({
    account: 'owner@example.test',
    now: 1_800_000_000_000,
    timeZone: 'UTC',
    calendar: { id: 'primary', name: 'Work' },
    event: {
      ref: 'calendar:primary:event:series_confirmed',
      title: 'Planning',
      start: '2026-12-09T09:00:00Z',
      end: '2026-12-09T09:30:00Z',
      allDay: false,
      attendees: [],
      recurring: true,
      status: 'confirmed',
      description: 'Review the next release.'
    }
  })
})
