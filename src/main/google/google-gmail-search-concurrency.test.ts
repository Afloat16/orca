import { setImmediate } from 'node:timers/promises'
import { expect, it } from 'vitest'
import type { GoogleApi } from './google-api-client'
import { searchGmail } from './google-gmail-read'

it('keeps Gmail search slots busy behind one slow thread without exceeding the user limit', async () => {
  const slow = Promise.withResolvers<void>()
  const continued = Promise.withResolvers<boolean>()
  const ids = Array.from({ length: 20 }, (_, index) => (index + 16).toString(16))
  const started: string[] = []
  let active = 0
  let peak = 0
  const unexpected = () => Promise.reject(new Error('Unexpected Google call'))
  const api: GoogleApi = {
    email: 'reader@example.com',
    bytes: unexpected,
    send: unexpected,
    get: async (_service, _url, read) => {
      const result = read({ threads: ids.map((id) => ({ id })) })
      if (result === null) {
        throw new Error('Invalid thread list')
      }
      return result
    },
    find: async (_service, url, read) => {
      const id = new URL(url).pathname.split('/').at(-1) ?? ''
      started.push(id)
      active++
      peak = Math.max(peak, active)
      try {
        await Promise.resolve()
        if (id === ids[0]) {
          await slow.promise
        }
        if (id === ids[10]) {
          continued.resolve(true)
        }
        return read({ id, messages: [{ id: `${id}1`, threadId: id, internalDate: '1' }] })
      } finally {
        active--
      }
    }
  }
  const searching = searchGmail(api, { query: 'in:inbox' })
  let refilled = false
  try {
    refilled = await Promise.race([continued.promise, setImmediate(false)])
  } finally {
    slow.resolve()
  }
  const result = await searching
  expect(refilled).toBe(true)
  expect(peak).toBeLessThanOrEqual(10)
  expect(started).toHaveLength(20)
  expect(result.threads.map((thread) => thread.ref)).toEqual(ids.map((id) => `gmail:thread:${id}`))
})
