import { SaxesParser, type SaxesTag } from 'saxes'
import { decodeXmlText } from '../xml/xml-recovery'

/**
 * Parsed `[Content_Types].xml`. Every OPC package has exactly one; it maps
 * parts to their content types via Default (by extension) and Override (by exact
 * part name) rules. Parsing is tolerant — a damaged content-types part still
 * yields whatever rules were readable.
 */
export interface ContentTypes {
  /** extension (lowercase) → content type */
  defaults: Map<string, string>
  /** part name (leading '/', as written) → content type */
  overrides: Map<string, string>
}

function getAttr(attrs: Record<string, string>, name: string): string | undefined {
  if (name in attrs) return attrs[name]
  const lower = name.toLowerCase()
  for (const key of Object.keys(attrs)) {
    if (key.toLowerCase() === lower) return attrs[key]
  }
  return undefined
}

export function parseContentTypes(bytes: Uint8Array): ContentTypes {
  const text = decodeXmlText(bytes)
  const defaults = new Map<string, string>()
  const overrides = new Map<string, string>()

  const parser = new SaxesParser({ fragment: true })
  parser.on('opentag', (tag: SaxesTag) => {
    // Parser runs without the xmlns option, so attributes are plain strings.
    const attrs = tag.attributes as Record<string, string>
    const local = (tag.name.split(':').pop() ?? tag.name).toLowerCase()
    if (local === 'default') {
      const ext = getAttr(attrs, 'Extension')?.toLowerCase()
      const ct = getAttr(attrs, 'ContentType')
      if (ext && ct) defaults.set(ext, ct)
    } else if (local === 'override') {
      const part = getAttr(attrs, 'PartName')
      const ct = getAttr(attrs, 'ContentType')
      if (part && ct) overrides.set(part, ct)
    }
  })
  parser.on('error', () => {
    /* tolerant: keep whatever parsed before the error */
  })
  try {
    parser.write(text)
    parser.close()
  } catch {
    /* ignore — partial map is still useful */
  }

  return { defaults, overrides }
}

/** Resolve the content type of a part (leading-'/' part name) via overrides then defaults. */
export function resolveContentType(ct: ContentTypes, partName: string): string | null {
  const override = ct.overrides.get(partName)
  if (override) return override
  const dot = partName.lastIndexOf('.')
  if (dot >= 0) {
    const ext = partName.slice(dot + 1).toLowerCase()
    const def = ct.defaults.get(ext)
    if (def) return def
  }
  return null
}
