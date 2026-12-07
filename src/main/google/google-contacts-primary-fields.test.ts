import { expect, it } from 'vitest'
import type { GoogleApi } from './google-api-client'
import { findContacts } from './google-contacts-read'

it('uses primary People fields independently of their response-array order', async () => {
  const primary = {
    names: [
      { displayName: 'Old Name', metadata: { primary: false } },
      { displayName: 'Alex Example', metadata: { primary: true } }
    ],
    emailAddresses: [
      { value: 'old@example.com' },
      { value: 'PREFERRED@example.com', metadata: { primary: true } }
    ],
    organizations: [
      { title: 'Intern', name: 'Old company' },
      { title: 'Engineer', name: 'Current company', metadata: { primary: true } }
    ]
  }
  const legacy = {
    names: [{ displayName: 'Legacy Person' }],
    emailAddresses: [{ value: 'legacy@example.com' }],
    organizations: [{ title: 'Writer', name: 'Press' }]
  }
  const unexpected = () => Promise.reject(new Error('Unexpected Google call'))
  const api: GoogleApi = {
    email: 'reader@example.com',
    find: unexpected,
    send: unexpected,
    bytes: unexpected,
    get: async (_service, url, read) => {
      const request = new URL(url)
      const response = request.pathname.endsWith('searchDirectoryPeople')
        ? { people: [primary] }
        : {
            results: request.searchParams.get('query')
              ? [{ person: request.pathname.includes('otherContacts') ? legacy : primary }]
              : []
          }
      const result = read(response)
      if (result === null) {
        throw new Error('Invalid People fixture')
      }
      return result
    }
  }
  const result = await findContacts(api, 'Alex')
  expect(result.people).toEqual([
    {
      name: 'Alex Example',
      emails: ['preferred@example.com', 'old@example.com'],
      source: 'contacts',
      title: 'Engineer, Current company'
    },
    {
      name: 'Legacy Person',
      emails: ['legacy@example.com'],
      source: 'other',
      title: 'Writer, Press'
    }
  ])
  expect(result.skipped).toEqual([])
})
