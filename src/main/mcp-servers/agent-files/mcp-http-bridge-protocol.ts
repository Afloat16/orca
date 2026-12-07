import type { McpServerConnection } from '../../../shared/mcp-servers/mcp-servers'
import {
  StreamableHTTPClientTransport,
  StreamableHTTPError
} from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import type { JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js'
import { errnoCodeOrUnknown } from '../../../shared/errors/errno-code'

export type Connect = () => Promise<McpServerConnection>
export type HttpConnection = Extract<McpServerConnection, { url: string }>
export type UpstreamTransport = Pick<
  StreamableHTTPClientTransport,
  | 'onmessage'
  | 'onerror'
  | 'onclose'
  | 'start'
  | 'send'
  | 'terminateSession'
  | 'close'
  | 'setProtocolVersion'
>

export const createHttpTransport = (connection: HttpConnection): UpstreamTransport =>
  new StreamableHTTPClientTransport(new URL(connection.url), {
    requestInit: { headers: connection.headers }
  })

/** A replayed handshake that gets no answer fails the message instead of holding every later one. */
export const HANDSHAKE_TIMEOUT_MS = 30_000
/** Bound best-effort DELETE session teardown so SIGTERM/SIGINT/EOF never hangs on a stalled server. */
export const TERMINATE_SESSION_TIMEOUT_MS = 2_000
export const RECONNECT_ID = 'orca-reconnect-'

/**
 * Rejects once `ms` have passed, until cancelled. Its rejection is already handled, so losing a
 * race to it never leaves an unhandled rejection behind.
 */
export function deadline(ms: number, message: string): { expired: Promise<never>; cancel(): void } {
  let timer: ReturnType<typeof setTimeout> | undefined
  const expired = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms)
  })
  void expired.catch(() => {})
  return { expired, cancel: () => clearTimeout(timer) }
}

export async function terminateSessionWithTimeout(
  upstream: UpstreamTransport,
  timeoutMs: number
): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    await Promise.race([
      Promise.resolve()
        .then(() => upstream.terminateSession())
        .catch(() => {}),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, timeoutMs)
        timer.unref?.()
      })
    ])
  } finally {
    clearTimeout(timer)
  }
}

export const waitForShutdown = (): Promise<void> =>
  new Promise((resolve) => {
    const done = (): void => {
      process.stdin.off('end', done).off('close', done)
      process.off('SIGINT', done).off('SIGTERM', done)
      resolve()
    }
    process.stdin.once('end', done).once('close', done)
    process.once('SIGINT', done).once('SIGTERM', done)
  })

/**
 * The server never ran the message: nothing listened (Orca restarted, so its relay moved), or it
 * refused the token or session before running anything.
 */
export function neverReachedServer(error: unknown): boolean {
  if (error instanceof StreamableHTTPError) {
    return error.code === 401 || error.code === 403 || error.code === 404
  }
  return error instanceof Error && errnoCodeOrUnknown(error.cause) === 'ECONNREFUSED'
}

export const isRequest = (
  message: JSONRPCMessage
): message is JSONRPCMessage & { id: string | number; method: string } =>
  'method' in message && 'id' in message
export const isInitialize = (message: JSONRPCMessage): boolean =>
  isRequest(message) && message.method === 'initialize'
export const isInitialized = (message: JSONRPCMessage): boolean =>
  'method' in message && !('id' in message) && message.method === 'notifications/initialized'
export const cancelledRequestId = (message: JSONRPCMessage): string | number | null => {
  if (!('method' in message) || 'id' in message || message.method !== 'notifications/cancelled') {
    return null
  }
  const id = message.params?.requestId
  return typeof id === 'string' || typeof id === 'number' ? id : null
}

/** Cancellation survives a failed send while the bridge waits for a replacement session. */
export class ForwardedMcpRequests {
  private readonly active = new Map<string | number, JSONRPCMessage>()
  private readonly cancelled = new WeakSet<JSONRPCMessage>()

  run(message: JSONRPCMessage, send: () => Promise<void>): Promise<void> {
    const cancelledId = cancelledRequestId(message)
    const request = cancelledId === null ? undefined : this.active.get(cancelledId)
    if (request) {
      this.cancelled.add(request)
    }
    if (!isRequest(message)) {
      return send()
    }
    this.active.set(message.id, message)
    return send().finally(() => {
      if (this.active.get(message.id) === message) {
        this.active.delete(message.id)
      }
      this.cancelled.delete(message)
    })
  }

  wasCancelled(message: JSONRPCMessage): boolean {
    return this.cancelled.has(message)
  }
}

export function sendBridgeError(
  transport: Pick<UpstreamTransport, 'send'>,
  id: string | number,
  error: unknown
): void {
  const message = error instanceof Error ? error.message : String(error)
  void transport.send({ jsonrpc: '2.0', id, error: { code: -32000, message } }).catch(() => {})
}

export function failBridgeMessage(
  transport: Pick<UpstreamTransport, 'send'>,
  message: JSONRPCMessage,
  error: unknown
): void {
  if (isRequest(message)) {
    sendBridgeError(transport, message.id, error)
  }
}
