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

it('uses the same case folding for simulated replacements and subsequent match counts', async () => {
  const doc = documentApi('\u1e9e z\n')
  await expect(
    replaceInDoc(doc.api, {
      ref: 'document-123456789012345',
      pairs: [
        { old: '\u00df', new: 'z' },
        { old: 'z', new: 'x' }
      ]
    })
  ).rejects.toThrow('2 times')
  expect(doc.saved()).toBe('\u1e9e z\n')
  const contextual = documentApi('A\u03a3A X')
  await expect(
    replaceInDoc(contextual.api, {
      ref: 'document-123456789012345',
      pairs: [
        { old: 'A X', new: '' },
        { old: '\u03a3', new: 'x' }
      ]
    })
  ).rejects.toThrow("isn't in the doc")
  expect(contextual.saved()).toBe('A\u03a3A X')
  const expanded = documentApi('\u0130 one two')
  await expect(
    replaceInDoc(expanded.api, {
      ref: 'document-123456789012345',
      pairs: [
        { old: 'one', new: 'two' },
        { old: 'two', new: 'three' }
      ]
    })
  ).rejects.toThrow('2 times')
  expect(expanded.saved()).toBe('\u0130 one two')
  const expandedNeedle = documentApi('\u0130 two')
  await expect(
    replaceInDoc(expandedNeedle.api, {
      ref: 'document-123456789012345',
      pairs: [
        { old: '\u0130', new: 'two' },
        { old: 'two', new: 'three' }
      ]
    })
  ).rejects.toThrow('2 times')
  expect(expandedNeedle.saved()).toBe('\u0130 two')
})
