import { SaxesParser } from 'saxes'

/**
 * Tolerant XML handling for OOXML parts. Strict parsers (DOMParser,
 * fast-xml-parser strict) throw away the whole document on the first bad byte —
 * useless for repair. Here we stream forward with saxes, keep everything up to
 * the failure point, record how far we got (dev prompt §3, spec §44), and
 * best-effort close open tags so the salvaged text is well-formed.
 */

// Characters not permitted in XML 1.0 (tab \t, LF \n, CR \r ARE allowed).
const XML_INVALID_CTRL = new RegExp('[\u0000-\u0008\u000B\u000C\u000E-\u001F]', 'g')

export interface XmlWellFormedResult {
  ok: boolean
  error?: string
  /** Character index reached before failure (or full length when ok). */
  position: number
}

export interface XmlRecoveryResult {
  wellFormed: boolean
  /** True if we had to alter the input to make it well-formed. */
  recovered: boolean
  /** Best-effort well-formed XML text. */
  xml: string
  originalLength: number
  /** How many characters parsed cleanly before the first error. */
  parsedLength: number
  /** Tags left open at the failure point, outermost-last. */
  unclosedTags: string[]
  strippedControlChars: number
  error?: string
}

/** Decode OOXML part bytes to text. OOXML parts are UTF-8; tolerate stray bytes. */
export function decodeXmlText(bytes: Uint8Array): string {
  let text = new TextDecoder('utf-8', { fatal: false }).decode(bytes)
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1) // strip BOM
  return text
}

/** Check whether text is well-formed XML, and how far a parser gets. */
export function checkWellFormed(text: string): XmlWellFormedResult {
  const parser = new SaxesParser({ fragment: false })
  let error: string | undefined
  let position = text.length
  parser.on('error', (e: Error) => {
    if (error === undefined) {
      error = e.message
      position = parser.position
    }
  })
  try {
    parser.write(text)
    parser.close()
  } catch (e) {
    if (error === undefined) {
      error = (e as Error).message
      position = parser.position
    }
  }
  return error === undefined ? { ok: true, position } : { ok: false, error, position }
}

/**
 * Best-effort recovery of a possibly-damaged XML part.
 * Strategy: strip illegal control chars → parse with saxes, tracking the open-tag
 * stack and first error position → if broken, truncate to the last complete tag
 * before the error and append synthetic closing tags for anything still open.
 */
export function recoverXml(bytes: Uint8Array): XmlRecoveryResult {
  const original = decodeXmlText(bytes)

  let strippedControlChars = 0
  const cleaned = original.replace(XML_INVALID_CTRL, () => {
    strippedControlChars++
    return ''
  })

  const stack: string[] = []
  let error: string | undefined
  let errorPos = cleaned.length

  const parser = new SaxesParser({ fragment: false })
  parser.on('opentag', (tag: { name: string; isSelfClosing: boolean }) => {
    if (!tag.isSelfClosing) stack.push(tag.name)
  })
  parser.on('closetag', () => {
    stack.pop()
  })
  parser.on('error', (e: Error) => {
    if (error === undefined) {
      error = e.message
      errorPos = parser.position
    }
  })
  // A mid-stream error (malformed markup) is different from merely reaching EOF
  // with tags still open. For the former we must cut back to the last complete
  // tag; for the latter we keep all the text and just append closing tags.
  try {
    parser.write(cleaned)
  } catch (e) {
    if (error === undefined) {
      error = (e as Error).message
      errorPos = parser.position
    }
  }
  const midStreamError = error !== undefined
  const midErrorPos = errorPos
  try {
    parser.close()
  } catch (e) {
    if (error === undefined) error = (e as Error).message
  }

  const unclosedTags = [...stack]
  const broken = error !== undefined || stack.length > 0

  let xml = cleaned
  if (broken) {
    let head = cleaned
    if (midStreamError) {
      // Malformed markup: cut back to the last complete tag.
      head = cleaned.slice(0, midErrorPos)
      const lastGt = head.lastIndexOf('>')
      if (lastGt >= 0) head = head.slice(0, lastGt + 1)
    } else {
      // Only unclosed tags at EOF: keep trailing text, but drop an incomplete
      // trailing tag ("…</it") if the tail after the last '>' contains a '<'.
      const lastGt = head.lastIndexOf('>')
      const tail = head.slice(lastGt + 1)
      if (tail.includes('<')) head = head.slice(0, lastGt + 1)
    }
    const closing = [...unclosedTags].reverse().map((n) => `</${n}>`).join('')
    xml = head + closing
  }

  const wellFormed = !broken && strippedControlChars === 0
  const result: XmlRecoveryResult = {
    wellFormed,
    recovered: xml !== original,
    xml,
    originalLength: original.length,
    parsedLength: midStreamError ? midErrorPos : cleaned.length,
    unclosedTags,
    strippedControlChars,
  }
  if (error !== undefined) result.error = error
  return result
}
