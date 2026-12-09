import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { PiRpcContextUsage } from './rpc-context-usage'
import { PiRpcMessages } from './rpc-messages'

it('keeps visible extension messages distinct through replay without interrupting assistant text', () => {
  // Captured from Pi 1.8.0 sendMessage commands, including its real same-millisecond pair.
  const frames: unknown[] = readFileSync(
    join(__dirname, '__fixtures__/extension-messages.jsonl'),
    'utf8'
  )
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line))
  const messages = new PiRpcMessages('first', new PiRpcContextUsage())
  messages.message({ type: 'message_start' }, 1)
  expect(
    messages.message(
      {
        type: 'message_update',
        assistantMessageEvent: { type: 'text_delta', contentIndex: 0, delta: 'Before ' }
      },
      2
    )
  ).toEqual([
    {
      type: 'text.delta',
      item: { id: 'message:first:1:0:assistant' },
      channel: 'assistant',
      text: 'Before '
    }
  ])
  const custom = frames.flatMap((frame) => messages.message(frame, 3))
  expect(custom.map((event) => (event.type === 'item.close' ? event.body : null))).toEqual([
    {
      kind: 'message',
      role: 'system',
      blocks: [{ type: 'text', text: 'Visible extension message from the real Pi 1.8.0 producer' }]
    },
    {
      kind: 'message',
      role: 'system',
      blocks: [
        { type: 'text', text: 'First visible text block' },
        { type: 'text', text: 'Second visible text block' }
      ]
    },
    { kind: 'message', role: 'system', blocks: [{ type: 'text', text: 'Visible pair message 1' }] },
    { kind: 'message', role: 'system', blocks: [{ type: 'text', text: 'Visible pair message 2' }] }
  ])
  const ids = custom.map((event) => (event.type === 'item.close' ? event.item : null))
  expect(new Set(ids).size).toBe(4)
  expect(
    messages.message(
      {
        type: 'message_update',
        assistantMessageEvent: { type: 'text_delta', contentIndex: 0, delta: 'after' }
      },
      4
    )
  ).toEqual([
    {
      type: 'text.delta',
      item: { id: 'message:first:1:0:assistant' },
      channel: 'assistant',
      text: 'after'
    }
  ])
  expect(
    messages.message(
      { type: 'message_end', message: { role: 'assistant', content: 'Before after' } },
      5
    )
  ).toEqual([
    { type: 'text.close', item: { id: 'message:first:1:0:assistant' }, text: 'Before after' }
  ])

  const replay = new PiRpcMessages('replay', new PiRpcContextUsage())
  expect(frames.flatMap((frame) => replay.message(frame, 6))).toEqual(custom)
  const partial = new PiRpcMessages('partial', new PiRpcContextUsage())
  expect(frames.slice(-2).flatMap((frame) => partial.message(frame, 7))).toEqual(custom.slice(-1))
})
