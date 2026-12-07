import { expect, it } from 'vitest'
import type { GoogleApi, GoogleWrite } from './google-api-client'
import { upsertSheet } from './google-sheets'

it('refuses an ambiguous stored key before writing any row in an upsert batch', async () => {
  const writes: GoogleWrite[] = []
  const api: GoogleApi = {
    email: 'owner@example.test',
    find: async (_service, _url, read) =>
      read({
        spreadsheetId: 'ambiguous-sheet-fixture',
        properties: { title: 'Records' },
        sheets: [{ properties: { title: 'Data' } }]
      }),
    get: async (_service, _url, read) => {
      const result = read({
        range: "'Data'!A1:B4",
        values: [
          ['Key', 'Value'],
          ['stable', 'old'],
          ['same', 'first'],
          [' same ', 'second']
        ]
      })
      if (result === null) {
        throw new Error('Invalid fixture')
      }
      return result
    },
    send: async (_service, write, read) => {
      writes.push(write)
      const result = read({})
      if (result === null) {
        throw new Error('Invalid write fixture')
      }
      return result
    },
    bytes: async () => {
      throw new Error('Unexpected download')
    }
  }

  await expect(
    upsertSheet(api, {
      ref: 'ambiguous-sheet-fixture',
      key: 'Key',
      values: [
        ['stable', 'changed'],
        ['same', 'replacement']
      ]
    })
  ).rejects.toThrow('Multiple rows match key "same"')
  expect(writes).toEqual([])

  // Duplicate keys unrelated to the requested update do not block a unique match.
  const result = await upsertSheet(api, {
    ref: 'ambiguous-sheet-fixture',
    key: 'Key',
    values: [['stable', 'changed']]
  })
  expect(result.done).toBe('Updated 1, added 0')
})
