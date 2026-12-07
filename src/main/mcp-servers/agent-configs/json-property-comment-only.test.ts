import { parse, type ParseError } from 'jsonc-parser'
import { expect, it } from 'vitest'
import { insertJsonProperties } from './json-property-insertion'

it('initializes a comments-only MCP config without losing its notes or line endings', () => {
  const servers = { fixture: { command: 'node', args: ['server.js'] } }
  for (const before of ['// Keep my configuration notes', '\uFEFF/* Keep my notes */\r\n']) {
    const after = insertJsonProperties(before, [], [['mcpServers', servers]])
    expect(after).not.toBeNull()
    expect(after?.startsWith(before)).toBe(true)
    const errors: ParseError[] = []
    const parsed: unknown = parse(after!.replace(/^\uFEFF/, ''), errors)
    expect(errors).toEqual([])
    expect(parsed).toEqual({ mcpServers: servers })
    if (before.includes('\r\n')) {
      expect(after?.replace(/\r\n/g, '')).not.toContain('\n')
    }
  }

  // Invalid root text and unterminated comments remain untouched by the caller.
  expect(insertJsonProperties('not JSON', [], [['fixture', servers]])).toBeNull()
  expect(insertJsonProperties('/* unfinished', [], [['mcpServers', servers]])).toBeNull()
})
