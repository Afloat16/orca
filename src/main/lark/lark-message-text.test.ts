import { describe, expect, it } from 'vitest'
import { extractLarkMessageText } from './lark-message-text'

describe('extractLarkMessageText', () => {
  it('retains rich-text link destinations without treating their URL paths as mentions', () => {
    const content = JSON.stringify({
      title: 'Resources',
      content: [
        [
          { tag: 'text', text: 'Compare ' },
          { tag: 'a', text: 'design', href: 'https://example.com/@_user_1/design' },
          { tag: 'text', text: ' with ' },
          { tag: 'a', text: 'https://example.com/reference', href: 'https://example.com/reference' }
        ],
        [{ tag: 'text', text: 'Ask @_user_10 afterwards.' }]
      ]
    })
    expect(
      extractLarkMessageText(
        'post',
        content,
        [{ key: '@_user_1', openId: 'ou_bot', name: 'Scout' }],
        'ou_bot'
      )
    ).toBe(
      'Resources\nCompare design (https://example.com/@_user_1/design) with https://example.com/reference\nAsk @_user_10 afterwards.'
    )
  })

  it('removes only the complete bot mention key and keeps line breaks', () => {
    const mentions = [
      { key: '@_user_1', openId: 'ou_bot', name: 'Scout' },
      { key: '@_user_10', openId: 'ou_maya', name: 'Maya' }
    ]
    const content = JSON.stringify({ text: '@_user_1 hi @_user_10\n  if ready:\n    run()' })
    expect(extractLarkMessageText('text', content, mentions, 'ou_bot')).toBe(
      'hi @_user_10\n  if ready:\n    run()'
    )
  })
})
