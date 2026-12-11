// Conversation ID helpers and message text/mention extraction for Feishu/Lark events.
import { asLarkRecord, asLarkString } from './lark-http-transport'
import type { LarkMessageMention } from './lark-ws-events'

export function larkConversationExternalId(appId: string, containerId: string): string {
  return `${appId}:${containerId}`
}

export function parseLarkConversationExternalId(
  externalId: string
): { appId: string; containerId: string } | null {
  const idx = externalId.indexOf(':')
  if (idx <= 0 || idx === externalId.length - 1) {
    return null
  }
  return { appId: externalId.slice(0, idx), containerId: externalId.slice(idx + 1) }
}

function postNodeText(value: unknown, clean: (text: string) => string): string {
  const node = asLarkRecord(value)
  const text = asLarkString(node?.text) ?? ''
  const href = node?.tag === 'a' ? asLarkString(node.href) : undefined
  if (href && href === text) {
    return href
  }
  const label = clean(text)
  return href ? (label ? `${label} (${href})` : href) : label
}

export function extractLarkMessageText(
  msgType: string,
  content: string,
  mentions: readonly LarkMessageMention[],
  botOpenId?: string
): string {
  const botMentions = mentions
    .filter((mention) => botOpenId && mention.openId === botOpenId)
    .map((mention) => {
      const escaped = mention.key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      return new RegExp(`${escaped}(?![A-Za-z0-9_])`, 'g')
    })
  const clean = (text: string): string =>
    botMentions.reduce((result, pattern) => result.replace(pattern, ''), text)
  let rawText = content
  try {
    const parsed = asLarkRecord(JSON.parse(content))
    if (msgType === 'text') {
      rawText = asLarkString(parsed?.text) ?? ''
    } else if (msgType === 'post' && parsed) {
      const title = clean(asLarkString(parsed.title) ?? '')
      const rows = (Array.isArray(parsed.content) ? parsed.content : []).flatMap((row) =>
        Array.isArray(row) ? [row.map((node) => postNodeText(node, clean)).join('')] : []
      )
      // Mention keys belong to text, never to a link's destination.
      return [title, ...rows].filter(Boolean).join('\n').trim()
    }
  } catch {
    rawText = content
  }
  return clean(rawText).trim()
}
