import { expect, it } from 'vitest'
import { appendRequests, markdownToDocText } from './google-docs-markdown'

it.each(['first  \n**second**', 'first\\\n**second**'])(
  'preserves an explicit hard break and the following Docs style range: %j',
  (markdown) => {
    expect(markdownToDocText(markdown)).toEqual({
      text: 'first\u000bsecond',
      paragraphs: [{ start: 0, end: 12 }],
      spans: [{ start: 6, end: 12, bold: true }]
    })
    expect(appendRequests(markdown, 5, true)).toEqual(
      expect.arrayContaining([
        { insertText: { location: { index: 5 }, text: '\nfirst\u000bsecond' } },
        {
          updateTextStyle: {
            range: { startIndex: 12, endIndex: 18 },
            textStyle: { bold: true },
            fields: 'bold'
          }
        }
      ])
    )
    expect(markdownToDocText('first\nsecond').text).toBe('first second')
    expect(markdownToDocText('first\\\\\nsecond').text).toBe('first\\ second')
    expect(markdownToDocText('first\\\n\nsecond').text).toBe('first\\\nsecond')
    expect(markdownToDocText('first  \n# second').text).toBe('first\nsecond')
  }
)
