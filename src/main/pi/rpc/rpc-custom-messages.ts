import type { ProviderTimelineEvent } from '../../native-chat/agent-session-timeline/provider-timeline-event'
import { digestPayload } from '../../native-chat/agent-session-journal/item-lifecycle/journal-payload-bounds'
import { ompCustomMessageBlocks } from '../../native-chat/transcript-decoding/transcript-line-decoders-omp'
import type { PiRpcMessageEvent } from './rpc-protocol'

/** Extension messages can arrive inside an assistant stream without opening or ending it. */
export class PiRpcCustomMessages {
  private ordinal = 0
  private readonly seen = new Map<string, number>()

  constructor(private readonly generation: string) {}

  reset(): void {
    this.seen.clear()
  }

  message(event: PiRpcMessageEvent): ProviderTimelineEvent[] {
    const message = event.message
    if (event.type !== 'message_end' || message?.display !== true) {
      return []
    }
    const blocks = ompCustomMessageBlocks(message)
    if (blocks.length === 0) {
      return []
    }
    const fallback = `custom:${this.generation}:${++this.ordinal}`
    let item = fallback
    if (typeof message.timestamp === 'number' && Number.isFinite(message.timestamp)) {
      // Pi can emit distinct custom messages in one millisecond; replay may begin at the later one.
      const digest = digestPayload(
        JSON.stringify([message.customType, message.content, message.details])
      )
      const key = `custom:ts:${message.timestamp}:${digest}`
      const seen = this.seen.get(key)
      if (seen !== undefined || this.seen.size < 256) {
        const count = seen ?? 0
        this.seen.set(key, count + 1)
        item = `${key}:${count}`
      }
    }
    return [{ type: 'item.close', item, body: { kind: 'message', role: 'system', blocks } }]
  }
}
