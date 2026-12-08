// Address headers per RFC 5322: display names may be quoted (with \-escapes) and hold commas, @ and
// <; (comments) and <angle-addrs> may hold commas too. Only the angle-addr, or a bare address, is real.

// `blank`: nothing but whitespace and comments; `unclosed`: a quote, comment or <...> never ends.
type Scanned = {
  outside: string
  lastAngle: string | null
  blank: boolean
  unclosed: boolean
  angleCount: number
  angleStart: number
  angleEnd: number
}

// Walks one header, dropping comments, keeping quoted text where it stands, and calling `at` for
// each char outside quotes, comments and angle brackets.
function scan(
  text: string,
  at?: (index: number) => void,
  commentAt?: (from: number, to: number) => void
): Scanned {
  let outside = ''
  let lastAngle: string | null = null
  let angle: string | null = null
  let angleCount = 0
  let angleStart = -1
  let angleEnd = -1
  let quoted = false
  let comment = 0
  let commentStart = 0
  let blank = true
  const keep = (part: string) => {
    if (angle === null) {
      outside += part
    } else {
      angle += part
    }
  }
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (comment === 0 && char !== '(' && char.trim()) {
      blank = false
    }
    if (comment > 0) {
      if (char === '\\') {
        i += 1
      } else {
        comment += char === '(' ? 1 : char === ')' ? -1 : 0
        if (comment === 0) {
          commentAt?.(commentStart, i + 1)
        }
      }
    } else if (quoted) {
      if (char === '\\') {
        keep(text.slice(i, i + 2))
        i += 1
      } else {
        keep(char)
        quoted = char !== '"'
      }
    } else if (char === '(') {
      comment = 1
      commentStart = i
    } else if (char === '"') {
      quoted = true
      keep(char)
    } else if (angle !== null) {
      if (char === '>') {
        lastAngle = angle
        angleEnd = i + 1
        angle = null
      } else {
        angle += char
      }
    } else if (char === '<') {
      angleCount += 1
      angleStart = i
      angle = ''
    } else {
      outside += char
      at?.(i)
    }
  }
  return {
    outside,
    lastAngle,
    blank,
    unclosed: quoted || comment > 0 || angle !== null,
    angleCount,
    angleStart,
    angleEnd
  }
}

/** Remove structured address comments, preserving parentheses inside quoted names. */
export function withoutAddressComments(entry: string): string {
  let result = ''
  let from = 0
  const { unclosed } = scan(entry, undefined, (start, end) => {
    result += `${entry.slice(from, start)} `
    from = end
  })
  return unclosed ? entry : result + entry.slice(from)
}

// A group name holds no address, so a colon after an address stays for validation to reject
// rather than silently dropping that address.
function isGroupName(prefix: string): boolean {
  let hasAddress = false
  const { lastAngle, blank } = scan(prefix, (index) => {
    hasAddress ||= prefix[index] === '@'
  })
  return !blank && lastAngle === null && !hasAddress
}

/**
 * A comma-separated address list, commas inside quoted names kept: `"Lee, Kim" <lk@x.com>, a@x.com`.
 * A group (`Team: a@x.com, b@x.com;`) gives its mailboxes; an empty one (`Undisclosed:;`) gives none.
 */
export function splitAddresses(header: string | undefined): string[] {
  const text = header ?? ''
  const entries: string[] = []
  let start = 0
  let inGroup = false
  // Only an entry's first colon can open a group, which keeps the name checks linear.
  let colonSeen = false
  scan(text, (index) => {
    const char = text[index]
    if (char === ':' && !colonSeen) {
      colonSeen = true
      if (isGroupName(text.slice(start, index))) {
        inGroup = true
        start = index + 1
      }
    } else if (char === ',' && inGroup) {
      // A mailbox inside a group can't open another group, so colonSeen stays set.
      entries.push(text.slice(start, index))
      start = index + 1
    } else if (char === ',' || (char === ';' && inGroup)) {
      // The entry or group ends here, so the next entry's first colon may open a group.
      entries.push(text.slice(start, index))
      start = index + 1
      colonSeen = false
      inGroup = false
    }
  })
  entries.push(text.slice(start))
  // RFC 5322 allows empty and comment-only entries; they name no one.
  return entries.map((entry) => entry.trim()).filter((entry) => !scan(entry).blank)
}

/**
 * One mailbox's real address, lowercased: inside its last `<...>`, else the bare address. Never
 * from the display name, so `"boss@x.com" <eve@x.com>` is eve@x.com.
 */
export function mailboxAddress(entry: string): string | null {
  const { outside, lastAngle, unclosed } = scan(entry)
  if (unclosed) {
    return null
  }
  // An unsplit group prefixes the address; an obsolete route (`<@relay:a@x.com>`) its hops.
  const raw = lastAngle ?? outside.replace(/;\s*$/, '')
  const address = raw
    .slice(raw.lastIndexOf(':') + 1)
    .trim()
    .toLowerCase()
  return /^[^\s@]+@[^\s@"]+$/.test(address) ? address : null
}

function mailboxName(text: string, allowEmpty = false): boolean {
  let invalid = false
  const { blank, unclosed, angleCount } = scan(text, (index) => {
    invalid ||= /[@<>:;,]/.test(text[index] ?? '')
  })
  return !unclosed && !invalid && angleCount === 0 && (allowEmpty || !blank)
}

/** Validate a complete input mailbox without changing permissive header extraction. */
export function validatedMailboxAddress(entry: string): string | null {
  const bare = scan(entry)
  const text = bare.outside.trim()
  if (!bare.unclosed && bare.angleCount === 0 && /^[^\s@<>]+@\[[^\s@[\]<>]+\]$/.test(text)) {
    return text.toLowerCase()
  }
  let colon = -1
  let semicolon = -1
  let invalid = false
  let scanned = scan(entry, (index) => {
    const char = entry[index]
    if (char === ':') {
      invalid ||= colon !== -1
      colon = index
    } else if (char === ';') {
      invalid ||= semicolon !== -1
      semicolon = index
    } else if (char === ',') {
      invalid = true
    }
  })
  if (scanned.unclosed || invalid || scanned.angleCount > 1) {
    return null
  }
  let mailbox = entry
  if (colon !== -1) {
    if (
      semicolon < colon ||
      !mailboxName(entry.slice(0, colon)) ||
      !scan(entry.slice(semicolon + 1)).blank
    ) {
      return null
    }
    mailbox = entry.slice(colon + 1, semicolon)
    scanned = scan(mailbox)
  } else if (semicolon !== -1) {
    return null
  }
  let raw = scanned.lastAngle ?? scanned.outside
  if (scanned.angleCount === 1) {
    if (
      !mailboxName(mailbox.slice(0, scanned.angleStart), true) ||
      !scan(mailbox.slice(scanned.angleEnd)).blank
    ) {
      return null
    }
    if (raw.trimStart().startsWith('@')) {
      const route =
        /^\s*@(?:\[[^\]\s@<>]+\]|[^\s@<>()[\],;:]+)(?:\s*,\s*@(?:\[[^\]\s@<>]+\]|[^\s@<>()[\],;:]+))*\s*:/.exec(
          raw
        )
      if (!route) {
        return null
      }
      raw = raw.slice(route[0].length)
    }
  }
  const address = raw.trim().toLowerCase()
  return !/[<>]/.test(address) && /^[^\s@]+@[^\s@]+$/.test(address) ? address : null
}

/** The real addresses in an address header, lowercased. */
export function mailboxAddresses(header: string | undefined): string[] {
  return splitAddresses(header).flatMap((entry) => mailboxAddress(entry) ?? [])
}
