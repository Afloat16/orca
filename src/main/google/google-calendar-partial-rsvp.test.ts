import { expect, it } from 'vitest'
import type { GoogleApi, GoogleWrite } from './google-api-client'
import { respondToCalendarEvent } from './google-calendar-write'

it('changes only the responding attendee when Google returns an incomplete guest list', async () => {
  const self = { email: 'me@example.com', self: true, responseStatus: 'needsAction' }
  const other = { email: 'other@example.com', responseStatus: 'accepted' }
  let attendees = [self, other]
  const event = { id: 'event1', start: { date: '2026-12-07' }, end: { date: '2026-12-08' } }
  const readBody = <T>(read: (body: unknown) => T | null, body: unknown): T => {
    const result = read(body)
    if (result === null) {
      throw new Error('Invalid response fixture')
    }
    return result
  }
  const api: GoogleApi = {
    email: self.email,
    async find(_service, url, read) {
      return readBody(
        read,
        url.includes('/calendarList/')
          ? { id: self.email, timeZone: 'UTC' }
          : { ...event, attendees: [self], attendeesOmitted: true }
      )
    },
    async send(_service, write: GoogleWrite, read) {
      // Calendar's documented array patch behavior: omitted attendees are retained only when
      // attendeesOmitted explicitly requests a participant-response update.
      const patch = write.json as { attendees: typeof attendees; attendeesOmitted?: boolean }
      attendees = patch.attendeesOmitted
        ? attendees.map(
            (attendee) =>
              patch.attendees.find((changed) => changed.email === attendee.email) ?? attendee
          )
        : patch.attendees
      return readBody(read, { ...event, attendees })
    },
    async get() {
      throw new Error('Unexpected get')
    },
    async bytes() {
      throw new Error('Unexpected bytes')
    }
  }

  const result = await respondToCalendarEvent(api, {
    ref: 'event1',
    answer: 'accept',
    now: Date.parse('2026-12-07T00:00:00Z')
  })

  expect(attendees).toEqual([{ ...self, responseStatus: 'accepted' }, other])
  expect(result.response).toBe('accepted')
})
