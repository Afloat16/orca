import { findInDocument, type DocText } from './google-docs-text'

export type ReplacePair = { old: string; new: string }

function replaceText(text: DocText, pair: ReplacePair, matchCase: boolean): DocText {
  const fold = (value: string) => (matchCase ? value : value.toLowerCase())
  const matches = findInDocument([text], pair.old, matchCase)
  const width = fold(pair.old).length
  const from: number[] = []
  const to: number[] = []
  if (fold(text.text).length !== text.text.length) {
    // Case folding can expand a character (for example, dotted capital I). Map the
    // folded match back to the original text, keeping its surrounding case intact.
    let offset = 0
    for (const character of text.text) {
      const foldedWidth = fold(character).length
      for (let index = 0; index < foldedWidth; index++) {
        from.push(offset + (foldedWidth === character.length ? index : 0))
        to.push(offset + (foldedWidth === character.length ? index + 1 : character.length))
      }
      offset += character.length
    }
  }
  const pieces: string[] = []
  let cursor = 0
  for (const { start } of matches) {
    pieces.push(text.text.slice(cursor, from[start] ?? start), pair.new)
    cursor = to[start + width - 1] ?? start + width
  }
  pieces.push(text.text.slice(cursor))
  return { ...text, text: pieces.join('') }
}

/** Validate the same successive document states that the atomic Docs batch will edit. */
export function replacementProblems(
  original: DocText[],
  pairs: ReplacePair[],
  matchCase: boolean,
  all: boolean
): string[] {
  let texts = original
  const problems: string[] = []
  for (const [index, pair] of pairs.entries()) {
    const short = pair.old.replace(/\s+/g, ' ').slice(0, 60)
    const label = pairs.length > 1 ? `Pair ${index + 1} ("${short}")` : `"${short}"`
    if (pair.old.includes('\n') || pair.old.includes(String.fromCharCode(11))) {
      problems.push(`${label} spans a line break; replace one paragraph at a time.`)
      continue
    }
    const count = findInDocument(texts, pair.old, matchCase).length
    if (count === 0) {
      problems.push(`${label} isn't in the doc. Copy it exactly from \`orca docs read\`.`)
    } else if (count > 1 && !all) {
      problems.push(
        `${label} is in the doc ${count} times. Quote more of the text around it, or pass --all.`
      )
    }
    if (index + 1 < pairs.length && count > 0) {
      texts = texts.map((text) => replaceText(text, pair, matchCase))
    }
  }
  return problems
}
