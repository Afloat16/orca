import { expect, it } from 'vitest'
import { splitAddresses } from '../../shared/google/email-address-list'
import { GoogleToolError, type GoogleApi } from './google-api-client'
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
          'local@host': { busy: [] },
          'sam@[127.0.0.1]': { busy: [] },
          'literal@[ipv6:2001:db8::1]': { busy: [] },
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
    with: splitAddresses(
      [
        '"Lee, Sam" <SAM@example.test>',
        'sam@example.test',
        'Owner <owner@example.test>',
        '"ops@team": sam@example.test, local@host;',
        '<@relay.x.com,@backup.x.com:sam@example.test>',
        '<@[IPv6:2001:db8::2]:sam@example.test>',
        'Local<local@host>',
        '<local@host>',
        'local@host',
        'literal@[IPv6:2001:db8::1]',
        'sam(work)@[127.0.0.1]',
        'Sam <SAM@[127.0.0.1]>',
        'sam@[127.0.0.1]',
        'literal(work)@[IPv6:2001:db8::1]',
        'Literal <LITERAL@[IPv6:2001:db8::1]>',
        '(work) literal@[IPv6:2001:db8::1] (team)'
      ].join(', ')
    ),
    duration: '30m',
    now: Date.parse('2026-12-08T09:00:00Z')
  })
  expect(result.people).toEqual([
    'sam@example.test',
    'local@host',
    'literal@[ipv6:2001:db8::1]',
    'sam@[127.0.0.1]'
  ])
  expect(result.unknown).toEqual([])
  expect(result.slots[0]).toEqual({
    start: '2026-12-08T11:00:00.000Z',
    end: '2026-12-08T11:30:00.000Z'
  })
})

it('rejects malformed attendee structure before consulting any calendar', async () => {
  const unexpectedProvider = async (): Promise<never> => {
    throw new Error('Unexpected provider request')
  }
  const api: GoogleApi = {
    email: 'owner@example.test',
    get: unexpectedProvider,
    find: unexpectedProvider,
    send: unexpectedProvider,
    bytes: unexpectedProvider
  }
  for (const header of [
    'a@x.com Team: b@x.com;',
    'a@x.com Team: owner@example.test;',
    '<ceo@x.com> evil: e@y.com;',
    'First <a@x.com> Second <b@x.com>',
    'First <a@x.com> trailing',
    '<@[relay:a@x.com>',
    'a@x.com b@x.com',
    'sam(work@[127.0.0.1]'
  ]) {
    await expect(
      suggestCalendarTime(api, {
        with: splitAddresses(header),
        duration: '30m',
        now: Date.parse('2026-12-08T09:00:00Z')
      })
    ).rejects.toThrow(GoogleToolError)
  }
})
