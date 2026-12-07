import { htmlStartTagEnd } from '../text/html-start-tag-end'

export type SvgIntrinsicSize = { width: number; height: number }

// CSS absolute units in px; percentages and font-relative units have no size outside a page.
const ABSOLUTE_UNIT_PX: Record<string, number> = {
  '': 1,
  px: 1,
  pt: 4 / 3,
  pc: 16,
  in: 96,
  cm: 96 / 2.54,
  mm: 96 / 25.4,
  q: 96 / 101.6
}

export function isSvgFilePath(filePath: string): boolean {
  return /\.svg$/i.test(filePath)
}

function documentTypeEnd(markup: string, from: number): number {
  let subsetDepth = 0
  for (let index = from; index < markup.length; index += 1) {
    const character = markup[index]
    if (character === '"' || character === "'") {
      index = markup.indexOf(character, index + 1)
      if (index === -1) {
        return -1
      }
    } else if (markup.startsWith('<!--', index)) {
      const end = markup.indexOf('-->', index + 4)
      if (end === -1) {
        return -1
      }
      index = end + 2
    } else if (markup.startsWith('<?', index)) {
      const end = markup.indexOf('?>', index + 2)
      if (end === -1) {
        return -1
      }
      index = end + 1
    } else if (character === '[') {
      subsetDepth += 1
    } else if (character === ']') {
      subsetDepth -= 1
    } else if (character === '>' && subsetDepth === 0) {
      return index + 1
    }
  }
  return -1
}

function readRootAttributeText(markup: string): string | null {
  let start = markup.charCodeAt(0) === 0xfeff ? 1 : 0
  while (start < markup.length) {
    while (/[\t\r\n ]/.test(markup[start] ?? '')) {
      start += 1
    }
    if (markup.startsWith('<!--', start)) {
      const end = markup.indexOf('-->', start + 4)
      if (end === -1) {
        return null
      }
      start = end + 3
    } else if (markup.startsWith('<?', start)) {
      const end = markup.indexOf('?>', start + 2)
      if (end === -1) {
        return null
      }
      start = end + 2
    } else if (markup.startsWith('<!DOCTYPE', start)) {
      start = documentTypeEnd(markup, start + 9)
      if (start === -1) {
        return null
      }
    } else {
      const name = /^<svg(?::svg)?(?=[\t\r\n />])/i.exec(markup.slice(start, start + 9))
      if (!name) {
        return null
      }
      const attributesStart = start + name[0].length
      const end = htmlStartTagEnd(markup, attributesStart)
      return end === -1 ? null : markup.slice(attributesStart, end)
    }
  }
  return null
}

function readAttributes(attributeText: string): Map<string, string> {
  const attributes = new Map<string, string>()
  const pattern = /\s+([^\s=/>]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/gy
  for (let match = pattern.exec(attributeText); match; match = pattern.exec(attributeText)) {
    const name = match[1].toLowerCase()
    if (!attributes.has(name)) {
      attributes.set(name, match[2] ?? match[3])
    }
  }
  return attributes
}

function readLength(value: string | null): number | null {
  const match = value?.trim().match(/^([+]?\d*\.?\d+(?:e[+-]?\d+)?)\s*([a-z]*)$/i)
  const unit = match ? ABSOLUTE_UNIT_PX[match[2].toLowerCase()] : undefined
  const length = match && unit !== undefined ? Number(match[1]) * unit : Number.NaN
  return length > 0 ? length : null
}

function readViewBox(value: string | null): SvgIntrinsicSize | null {
  const [, , width, height] = (value ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number)
  return width > 0 && height > 0 ? { width, height } : null
}

/**
 * The size an SVG draws at 100%: absolute `width`/`height`, a missing one derived from the
 * `viewBox` ratio, else the `viewBox` itself. Browsers report 300×150-style defaults instead.
 */
export function readSvgIntrinsicSize(markup: string): SvgIntrinsicSize | null {
  const attributeText = readRootAttributeText(markup)
  if (attributeText === null) {
    return null
  }
  const attributes = readAttributes(attributeText)
  const width = readLength(attributes.get('width') ?? null)
  const height = readLength(attributes.get('height') ?? null)
  if (width !== null && height !== null) {
    return { width, height }
  }
  const viewBox = readViewBox(attributes.get('viewbox') ?? null)
  if (!viewBox) {
    return null
  }
  if (width !== null) {
    return { width, height: (width * viewBox.height) / viewBox.width }
  }
  if (height !== null) {
    return { width: (height * viewBox.width) / viewBox.height, height }
  }
  return viewBox
}

/** UTF-8 SVG markup from base64 bytes; null when they are not text, such as gzipped `.svgz` data. */
export function decodeSvgBase64(base64: string): string | null {
  try {
    const binary = atob(base64.replace(/\s/g, ''))
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
    const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
    return text.includes('\0') ? null : text
  } catch {
    return null
  }
}

/** An `<img>` source for SVG markup; images never run the document's scripts or fetch its references. */
export function svgMarkupDataUri(markup: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`
}
