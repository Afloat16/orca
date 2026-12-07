/** Join only shell continuations; a literal backslash must not absorb the next server command. */
export function mcpPasteLines(text: string, platform: NodeJS.Platform): string[] {
  const source = text.split(/\r?\n/)
  if (platform === 'win32') {
    return source
  }
  const lines: string[] = []
  let pending = ''
  let quote: "'" | '"' | null = null
  for (let lineIndex = 0; lineIndex < source.length; lineIndex++) {
    const line = source[lineIndex]!
    // Whole comment lines are ignored by the paste reader, including their quotes and slashes.
    if (pending === '' && line.trimStart().startsWith('#')) {
      lines.push(line)
      continue
    }
    let continued = false
    for (let index = 0; index < line.length; index++) {
      const char = line[index]
      if (char === '\\' && quote !== "'") {
        if (index === line.length - 1 && lineIndex < source.length - 1) {
          continued = true
          break
        }
        if (quote === null || '$`"\\'.includes(line[index + 1] ?? '\0')) {
          index += 1
          continue
        }
      }
      if (char === quote) {
        quote = null
      } else if (quote === null && (char === "'" || char === '"')) {
        quote = char
      }
    }
    pending += continued ? line.slice(0, -1) : line
    if (!continued) {
      lines.push(pending)
      pending = ''
      quote = null
    }
  }
  return lines
}
