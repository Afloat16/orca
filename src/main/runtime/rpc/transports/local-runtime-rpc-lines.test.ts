import { expect, it } from 'vitest'
import { localRuntimeRpcLines } from './local-runtime-rpc-lines'

it('applies the UTF-8 ceiling to each LF-terminated request across coalesced and fragmented input', () => {
  const messages: string[] = []
  let rejected = 0
  const feed = localRuntimeRpcLines(
    (message) => messages.push(message),
    () => rejected++
  )
  const prefix = '{"id":1,"text":"'
  const first = `${prefix}${'界'.repeat(349_517)}xxxxxx"}`
  // 1,048,576 UTF-8 bytes including LF, followed by another complete request and a partial one.
  feed(first.slice(0, -16))
  feed(`${first.slice(-16)}\n {"id":2}\r\n{"id":3`)
  feed('}\n')
  expect(messages).toEqual([first, '{"id":2}', '{"id":3}'])
  expect(rejected).toBe(0)

  // The same frame with one extra byte still terminates the connection before later requests.
  feed(first.slice(0, -16))
  feed(`${first.slice(-16)} \n{"id":4}\n`)
  feed('{"id":5}\n')
  expect(rejected).toBe(1)
  expect(messages).toEqual([first, '{"id":2}', '{"id":3}'])
})
