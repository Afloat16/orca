import { Buffer } from 'node:buffer'
import { MAX_LOCAL_RUNTIME_RPC_MESSAGE_BYTES } from '../../../../shared/remote-runtime/rpc/local-runtime-rpc-limits'

/** The socket's UTF-8 decoder has already joined split codepoints. The limit includes LF. */
export function localRuntimeRpcLines(
  onMessage: (message: string) => void,
  onOversized: () => void
): (chunk: string) => void {
  let pending = ''
  let retainedBytes = 0
  let oversized = false
  return (chunk) => {
    if (oversized) {
      return
    }
    let start = 0
    while (start < chunk.length) {
      const newline = chunk.indexOf('\n', start)
      const end = newline === -1 ? chunk.length : newline + 1
      const segment = chunk.slice(start, end)
      retainedBytes += Buffer.byteLength(segment, 'utf8')
      if (retainedBytes > MAX_LOCAL_RUNTIME_RPC_MESSAGE_BYTES) {
        oversized = true
        pending = ''
        onOversized()
        return
      }
      pending += segment
      if (newline === -1) {
        return
      }
      const message = pending.trim()
      pending = ''
      retainedBytes = 0
      if (message) {
        onMessage(message)
      }
      start = end
    }
  }
}
