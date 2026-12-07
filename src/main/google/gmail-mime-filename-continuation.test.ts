import { expect, it } from 'vitest'
import { buildMimeMessage } from './gmail-mime-message'

it('round-trips long attachment filenames without overlong MIME lines', () => {
  const filename = `${'文'.repeat(120)}.txt`
  const message = buildMimeMessage({
    to: ['reader@example.test'],
    cc: [],
    bcc: [],
    subject: 'Attachment',
    body: 'Attached',
    attachments: [{ name: filename, data: Buffer.from('payload') }]
  })
  expect(message.split('\r\n').every((line) => Buffer.byteLength(line) <= 998)).toBe(true)
  const parts = [...message.matchAll(/filename\*(\d+)\*=([^;\r\n]*)/g)]
  expect(parts[0]?.[2]).toMatch(/^UTF-8''/)
  expect(parts.map((part) => Number(part[1]))).toEqual(parts.map((_, index) => index))
  const encoded = parts
    .map((part) => part[2])
    .join('')
    .replace(/^UTF-8''/, '')
  expect(decodeURIComponent(encoded)).toBe(filename)
})
