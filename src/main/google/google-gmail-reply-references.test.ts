import { expect, it } from 'vitest'
import type { GoogleApi } from './google-api-client'
import { saveGmailDraft } from './google-gmail-write'

async function replyHeaders(threading: Record<string, string>): Promise<string> {
  let uploaded = ''
  const original = {
    id: '1234567890abcdef',
    threadId: 'fedcba0987654321',
    payload: {
      mimeType: 'text/plain',
      body: { data: '' },
      headers: Object.entries({
        From: 'sender@example.com',
        To: 'reader@example.com',
        Subject: 'Plan',
        ...threading
      }).map(([name, value]) => ({ name, value }))
    }
  }
  const unexpected = () => Promise.reject(new Error('Unexpected Google call'))
  const api: GoogleApi = {
    email: 'reader@example.com',
    bytes: unexpected,
    find: unexpected,
    get: async (_service, _url, read) => {
      const value = read(original)
      if (value === null) {
        throw new Error('Invalid original')
      }
      return value
    },
    send: async (_service, write, read) => {
      uploaded = String(write.raw?.body)
      const value = read({ id: 'draft1', message: original })
      if (value === null) {
        throw new Error('Invalid draft response')
      }
      return value
    }
  }
  await saveGmailDraft(api, {
    to: [],
    cc: [],
    bcc: [],
    attachments: [],
    replyTo: 'gmail:msg:1234567890abcdef',
    body: 'Agreed'
  })
  return uploaded.replace(/\r\n[ \t]+/g, ' ')
}

const cases: { name: string; headers: Record<string, string>; expected: string }[] = [
  {
    name: 'a single parent In-Reply-To with surrounding comments',
    headers: {
      'Message-ID': '<parent@example.com>',
      'In-Reply-To': '(thread) <root@example.com> (root)'
    },
    expected: 'References: <root@example.com> <parent@example.com>\r\n'
  },
  {
    name: 'existing ancestry when the parent has no Message-ID',
    headers: { References: '<root@example.com>' },
    expected: 'References: <root@example.com>\r\n'
  }
]

it.each(cases)('keeps $name in the saved reply', async ({ headers, expected }) => {
  expect(await replyHeaders(headers)).toContain(expected)
  expect(
    await replyHeaders({
      'Message-ID': '<parent@example.com>',
      References: '<first@example.com>',
      'In-Reply-To': '<ignored@example.com>'
    })
  ).toContain('References: <first@example.com> <parent@example.com>\r\n')
  expect(
    await replyHeaders({
      'Message-ID': '<parent@example.com>',
      'In-Reply-To': '<one@example.com> <two@example.com>'
    })
  ).toContain('References: <parent@example.com>\r\n')
})
