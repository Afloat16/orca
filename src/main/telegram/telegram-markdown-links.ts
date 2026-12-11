const LINK_START = /\[([^\]]+)\]\(/g
const PAREN_ESCAPE = /[()\\]/

function destinationEnds(text: string): Map<number, number> {
  const ends = new Map<number, number>()
  const openings: number[] = []
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!
    if (char === '\\' && PAREN_ESCAPE.test(text[index + 1] ?? '')) {
      index += 1
    } else if (/[\s\uE000]/.test(char)) {
      // Whitespace and the inline-code placeholder cannot be part of a bare destination.
      openings.length = 0
    } else if (char === '(') {
      openings.push(index)
    } else if (char === ')') {
      const open = openings.pop()
      if (open !== undefined) {
        ends.set(open, index)
      }
    }
  }
  return ends
}

export function replaceTelegramMarkdownLinks(
  text: string,
  render: (label: string, url: string) => string
): string {
  if (!text.includes('](')) {
    return text
  }
  // Index once so incomplete links cannot repeatedly scan the same suffix.
  const ends = destinationEnds(text)
  const parts: string[] = []
  let copied = 0
  for (const match of text.matchAll(LINK_START)) {
    const open = match.index + match[0].length - 1
    const end = ends.get(open)
    if (match.index < copied || end === undefined || end === open + 1) {
      continue
    }
    const url = text.slice(open + 1, end).replace(/\\([()\\])/g, '$1')
    parts.push(text.slice(copied, match.index), render(match[1]!, url))
    copied = end + 1
  }
  parts.push(text.slice(copied))
  return parts.join('')
}
