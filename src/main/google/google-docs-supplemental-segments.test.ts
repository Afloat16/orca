import { expect, it } from 'vitest'
import type { GoogleApi } from './google-api-client'
import { readDoc } from './google-docs'

it('reads header, footer and footnote text and suggestions alongside each document body', async () => {
  const segment = (content: string, suggestedInsertionIds?: string[]) => ({
    content: [{ paragraph: { elements: [{ textRun: { content, suggestedInsertionIds } }] } }]
  })
  const content = {
    body: segment('Main text\n'),
    headers: { header1: segment('Confidential\n') },
    footers: { footer1: segment('Revision 3\n') },
    footnotes: { note1: segment('Source detail\n', ['suggestion1']) }
  }
  for (const structure of [{ tabs: [{ documentTab: content }] }, content]) {
    const api: GoogleApi = {
      email: 'reader@example.test',
      find: async (_service, _url, read) =>
        read({ documentId: 'supplemental-doc-fixture', ...structure }),
      get: async (_service, _url, read) => {
        const result = read({ comments: [] })
        if (result === null) {
          throw new Error('Invalid comment response')
        }
        return result
      },
      send: async () => {
        throw new Error('Unexpected write')
      },
      bytes: async () => {
        throw new Error('Unexpected download')
      }
    }

    const result = await readDoc(api, { ref: 'supplemental-doc-fixture' })
    expect(result.text).toBe(
      'Main text\n\n=== Header: header1 ===\nConfidential\n\n' +
        '=== Footer: footer1 ===\nRevision 3\n\n=== Footnote: note1 ===\n[+Source detail+]'
    )
    expect(result.suggestions).toBe(1)
  }
})
