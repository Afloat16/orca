import { expect, it } from 'vitest'
import { markdownToDocText } from './google-docs-markdown'

it('removes code-span padding while keeping literal spaces and later style positions', () => {
  expect(markdownToDocText('Use `` `name` `` then **next**.')).toEqual({
    text: 'Use `name` then next.',
    paragraphs: [{ start: 0, end: 21 }],
    spans: [
      { start: 4, end: 10, code: true },
      { start: 16, end: 20, bold: true }
    ]
  })
  expect(markdownToDocText('`  x  ` and `   `').text).toBe(' x  and    ')
})
