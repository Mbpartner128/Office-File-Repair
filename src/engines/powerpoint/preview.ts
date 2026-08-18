import { SaxesParser, type SaxesTag } from 'saxes'
import type { ResilientZipReader } from '../../core/zip/resilient-zip-reader'
import { recoverXml } from '../../core/xml/xml-recovery'
import { parseRelationships, resolveTarget } from '../../core/opc/relationships'
import type { PptxPreview } from '../../shared/preview'

const PRESENTATION = 'ppt/presentation.xml'
const PRESENTATION_RELS = 'ppt/_rels/presentation.xml.rels'
const MAX_SLIDES = 50

/**
 * Extract a lightweight PPTX preview (spec §21/§29): slide count and a title for
 * each slide (its first text run). Read-only interpretation for preview only
 * (dev prompt §1); tolerant of damaged parts.
 */
export async function extractPptxPreview(reader: ResilientZipReader): Promise<PptxPreview> {
  const slideEntries = await orderedSlideEntries(reader)
  const titles: string[] = []
  for (const entryName of slideEntries.slice(0, MAX_SLIDES)) {
    const entry = reader.getEntry(entryName)
    if (!entry) {
      titles.push('')
      continue
    }
    const xml = recoverXml((await reader.readEntry(entry)).data).xml
    titles.push(firstText(xml))
  }
  return { kind: 'pptx', slideCount: slideEntries.length, titles }
}

/** Slide entry names in presentation order (via the sldIdLst → rels), or by scan. */
async function orderedSlideEntries(reader: ResilientZipReader): Promise<string[]> {
  const relTargets = new Map<string, string>()
  const relsEntry = reader.getEntry(PRESENTATION_RELS)
  if (relsEntry) {
    const relsData = (await reader.readEntry(relsEntry)).data
    for (const rel of parseRelationships(relsData)) {
      if (rel.type.endsWith('/slide')) {
        relTargets.set(rel.id, resolveTarget('/' + PRESENTATION, rel.target).replace(/^\//, ''))
      }
    }
  }

  const ordered: string[] = []
  const presEntry = reader.getEntry(PRESENTATION)
  if (presEntry) {
    const xml = recoverXml((await reader.readEntry(presEntry)).data).xml
    const parser = new SaxesParser({ fragment: true })
    parser.on('opentag', (tag: SaxesTag) => {
      if ((tag.name.split(':').pop() ?? tag.name).toLowerCase() !== 'sldid') return
      const attrs = tag.attributes as Record<string, string>
      const rid = attrs['r:id'] ?? attrs['r:Id'] ?? attrs['id']
      const target = rid ? relTargets.get(rid) : undefined
      if (target) ordered.push(target)
    })
    parser.on('error', () => {})
    try {
      parser.write(xml)
      parser.close()
    } catch {
      /* tolerant */
    }
  }

  if (ordered.length > 0) return ordered
  // Fallback: any slide parts present, sorted.
  return reader.entries
    .filter((e) => !e.isDirectory && /^ppt\/slides\/slide[^/]*\.xml$/.test(e.normalizedName))
    .map((e) => e.normalizedName)
    .sort()
}

/** First non-empty text run (<a:t>) in a slide, used as its title. */
function firstText(xml: string): string {
  let inT = false
  let title = ''
  let done = false
  const parser = new SaxesParser({ fragment: true })
  parser.on('opentag', (tag: SaxesTag) => {
    if ((tag.name.split(':').pop() ?? tag.name).toLowerCase() === 't') inT = true
  })
  parser.on('text', (t: string) => {
    if (inT && !done && t.trim() !== '') {
      title = t.trim()
      done = true
    }
  })
  parser.on('closetag', (tag: SaxesTag) => {
    if ((tag.name.split(':').pop() ?? tag.name).toLowerCase() === 't') inT = false
  })
  parser.on('error', () => {})
  try {
    parser.write(xml)
    parser.close()
  } catch {
    /* tolerant */
  }
  return title
}
