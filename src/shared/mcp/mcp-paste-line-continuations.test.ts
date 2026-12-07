import { describe, expect, it } from 'vitest'
import { parseMcpServersPaste } from '../bot-tool-paste'

const second = 'codex mcp add docs --url https://docs.example.com/mcp'
const docs = { name: 'docs', url: 'https://docs.example.com/mcp' }

describe('MCP paste command boundaries', () => {
  it('keeps a Windows directory separator before the next server line', () => {
    const source = ['codex mcp add files -- node server.js C:\\workspace\\', second].join('\r\n')
    expect(parseMcpServersPaste(source, 'win32')).toEqual([
      { name: 'files', command: 'node', args: ['server.js', 'C:\\workspace\\'] },
      docs
    ])
  })

  it('keeps a POSIX escaped backslash before the next server line', () => {
    const source = ['codex mcp add files -- node server.js /tmp/literal\\\\', second].join('\n')
    expect(parseMcpServersPaste(source, 'linux')).toEqual([
      { name: 'files', command: 'node', args: ['server.js', '/tmp/literal\\'] },
      docs
    ])
  })

  it('refuses a quoted newline instead of silently rewriting its literal argument', () => {
    const source = "codex mcp add files -- node server.js 'before\\\nafter'"
    expect(() => parseMcpServersPaste(source, 'darwin')).toThrow(/balanced quotes/)
    expect(
      parseMcpServersPaste('codex mcp add files -- node server.js "before\\\nafter"', 'darwin')
    ).toEqual([{ name: 'files', command: 'node', args: ['server.js', 'beforeafter'] }])
  })
})
