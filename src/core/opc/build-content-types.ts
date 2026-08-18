import type { ContentTypes } from './content-types'

/**
 * Regenerate `[Content_Types].xml` from the parts that actually survive
 * (dev prompt §1 step 3). We reuse the original file's declared types wherever
 * possible and only fall back to sensible defaults by extension. We never
 * declare a type for a part that isn't present.
 */

const REL_TYPE = 'application/vnd.openxmlformats-package.relationships+xml'
const XML_TYPE = 'application/xml'

const FALLBACK_EXT_TYPES: Record<string, string> = {
  bin: 'application/vnd.ms-office.vbaProject',
  png: 'image/png',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  gif: 'image/gif',
  bmp: 'image/bmp',
  tiff: 'image/tiff',
  emf: 'image/x-emf',
  wmf: 'image/x-wmf',
}

function extOf(partName: string): string | null {
  const dot = partName.lastIndexOf('.')
  return dot >= 0 ? partName.slice(dot + 1).toLowerCase() : null
}

function escapeAttr(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * @param survivingPartNames leading-'/' part names present in the rebuilt package
 * @param original the original (possibly partial) content types, or null
 */
export function buildContentTypesXml(
  survivingPartNames: readonly string[],
  original: ContentTypes | null,
): Uint8Array {
  const defaults = new Map<string, string>()
  defaults.set('rels', REL_TYPE)
  defaults.set('xml', XML_TYPE)

  const overrides = new Map<string, string>()

  for (const partName of survivingPartNames) {
    if (partName === '/[Content_Types].xml') continue

    // An explicit Override always wins and preserves the exact type.
    const ov = original?.overrides.get(partName)
    if (ov) {
      overrides.set(partName, ov)
      continue
    }

    const ext = extOf(partName)
    if (ext && !defaults.has(ext)) {
      const type = original?.defaults.get(ext) ?? FALLBACK_EXT_TYPES[ext]
      if (type) defaults.set(ext, type)
    }
  }

  const parts: string[] = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
  ]
  for (const [ext, type] of defaults) {
    parts.push(`<Default Extension="${escapeAttr(ext)}" ContentType="${escapeAttr(type)}"/>`)
  }
  for (const [partName, type] of overrides) {
    parts.push(`<Override PartName="${escapeAttr(partName)}" ContentType="${escapeAttr(type)}"/>`)
  }
  parts.push('</Types>')
  return new TextEncoder().encode(parts.join(''))
}
