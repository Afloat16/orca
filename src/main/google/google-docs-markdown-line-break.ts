/** Continue one Docs paragraph, preserving Markdown's explicit hard line break. */
export function continueMarkdownParagraph(sourceLine: string, renderedLine: string): string {
  const escapedBreak = (/\\+$/.exec(sourceLine)?.[0].length ?? 0) % 2 === 1
  // Docs stores Shift+Enter as a vertical tab inside the same paragraph.
  const separator = escapedBreak || sourceLine.endsWith('  ') ? '\u000b' : ' '
  return `${escapedBreak ? renderedLine.slice(0, -1) : renderedLine}${separator}`
}
