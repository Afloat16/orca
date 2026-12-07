import { parse, parseTree, type ParseError } from 'jsonc-parser'
import { findActiveJsonNode, skipTrivia } from './json-property-removal'

function lineIndent(text: string, offset: number): string {
  return /^[ \t]*/.exec(text.slice(text.lastIndexOf('\n', offset - 1) + 1))?.[0] ?? ''
}

/**
 * Adds each `[name, value]`, in order, as the last properties of the object at `path`, indented like
 * their siblings, from one parse. Only the new text goes in (no reformatting), so
 * `removeJsonProperties` takes back exactly these bytes. A comments-only root gains an object
 * after its notes. Null when any other `path` has no object.
 */
export function insertJsonProperties(
  text: string,
  path: readonly string[],
  properties: readonly (readonly [string, unknown])[]
): string | null {
  const tree = parseTree(text, [], { allowTrailingComma: true })
  const object = findActiveJsonNode(tree, path)
  const eol = text.includes('\r\n') ? '\r\n' : '\n'
  if (!tree && path.length === 0) {
    const errors: ParseError[] = []
    const body = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
    const parsed: unknown = parse(body, errors, { allowEmptyContent: true })
    if (parsed === undefined && errors.length === 0) {
      if (properties.length === 0) {
        return text
      }
      const root = JSON.stringify(Object.fromEntries(properties), null, 2).replace(/\n/g, eol)
      return `${text}${text.endsWith('\n') || text === '' ? '' : eol}${root}${eol}`
    }
  }
  if (!object || object.type !== 'object') {
    return null
  }
  if (properties.length === 0) {
    return text
  }
  const outer = lineIndent(text, object.offset)
  const last = object.children?.at(-1)
  const indent = last ? lineIndent(text, last.offset) : `${outer}  `
  const unit = indent.length > outer.length ? indent.slice(outer.length) : '  '
  const property = properties
    .map(
      ([name, value]) =>
        `${JSON.stringify(name)}: ${JSON.stringify(value, null, unit)
          .split('\n')
          .join(eol + indent)}`
    )
    .join(`,${eol}${indent}`)
  if (!last) {
    // An empty object: the properties go on their own lines before `}`, after any comment inside.
    const close = object.offset + object.length - 1
    const inside = text.slice(object.offset + 1, close).trimEnd()
    return `${text.slice(0, object.offset + 1)}${inside}${eol}${indent}${property}${eol}${outer}${text.slice(close)}`
  }
  const end = last.offset + last.length
  const after = skipTrivia(text, end)
  // A trailing comma the user left stays where it is; the new property follows it.
  return text[after] === ','
    ? `${text.slice(0, after + 1)}${eol}${indent}${property}${text.slice(after + 1)}`
    : `${text.slice(0, end)},${eol}${indent}${property}${text.slice(end)}`
}
