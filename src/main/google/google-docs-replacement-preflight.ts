import { escapeRegex } from '../../shared/text/regex-escaping'
import { findInDocument, type DocText } from './google-docs-text'

export type ReplacePair = { old: string; new: string }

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
      const pattern = new RegExp(escapeRegex(pair.old), matchCase ? 'g' : 'gi')
      texts = texts.map((text) => ({
        ...text,
        // A callback keeps replacement dollars literal, like Google's replaceText.
        text: text.text.replace(pattern, () => pair.new)
      }))
    }
  }
  return problems
}
