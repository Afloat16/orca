import { expect, it } from 'vitest'
import { z } from 'zod'
import type { GoogleApi } from './google-api-client'
import { replaceInDoc } from './google-docs'

const Batch = z.object({
  requests: z.array(
    z.object({
      replaceAllText: z.object({
        containsText: z.object({ text: z.string(), matchCase: z.boolean() }),
        replaceText: z.string()
      })
    })
  )
})

function documentApi(original: string) {
  let saved = original
  const unexpected = () => Promise.reject(new Error('Unexpected Google call'))
  const api: GoogleApi = {
    email: 'writer@example.com',
    get: unexpected,
    bytes: unexpected,
    find: async (_service, _url, read) =>
      read({
        documentId: 'document-123456789012345',
        revisionId: 'unchanged',
        body: {
          content: [{ paragraph: { elements: [{ startIndex: 1, textRun: { content: saved } }] } }]
        }
      }),
    send: async (_service, request, read) => {
      const replies = []
      for (const { replaceAllText: pair } of Batch.parse(request.json).requests) {
        let changed = 0
        saved = saved.replaceAll(pair.containsText.text, () => {
          changed++
          return pair.replaceText
        })
        replies.push({ replaceAllText: { occurrencesChanged: changed } })
      }
      const result = read({ replies })
      if (result === null) {
        throw new Error('Invalid response')
      }
      return result
    }
  }
  return { api, saved: () => saved }
}

it('refuses a batch whose earlier replacement makes a later exact match ambiguous', async () => {
  const doc = documentApi('one two\n')
  await expect(
    replaceInDoc(doc.api, {
      ref: 'document-123456789012345',
      matchCase: true,
      pairs: [
        { old: 'one', new: 'two' },
        { old: 'two', new: 'three' }
      ]
    })
  ).rejects.toThrow('2 times')
  expect(doc.saved()).toBe('one two\n')
  await replaceInDoc(doc.api, {
    ref: 'document-123456789012345',
    matchCase: true,
    all: true,
    pairs: [
      { old: 'one', new: 'two' },
      { old: 'two', new: 'three' }
    ]
  })
  expect(doc.saved()).toBe('three three\n')
})

it('refuses a batch whose earlier replacement consumes a later exact match', async () => {
  const doc = documentApi('one two\n')
  await expect(
    replaceInDoc(doc.api, {
      ref: 'document-123456789012345',
      matchCase: true,
      pairs: [
        { old: 'one two', new: 'three' },
        { old: 'two', new: 'four' }
      ]
    })
  ).rejects.toThrow("isn't in the doc")
  expect(doc.saved()).toBe('one two\n')
})
