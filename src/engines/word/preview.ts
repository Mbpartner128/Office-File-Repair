import { SaxesParser, type SaxesTag } from 'saxes'
import type { ResilientZipReader } from '../../core/zip/resilient-zip-reader'
import { recoverXml } from '../../core/xml/xml-recovery'
import type { WordPreview } from '../../shared/preview'

const DOCUMENT = 'word/document.xml'
const MAX_OPENING = 240

/**
 * Extract a lightweight DOCX preview (spec §29): opening text, an estimated page
 * count, paragraph count, and image count. Read-only interpretation for preview
 * only (dev prompt §1); tolerant of damaged body XML.
 */
export async function extractWordPreview(reader: ResilientZipReader): Promise<WordPreview> {
  const imageCount = reader.entries.filter(
    (e) => !e.isDirectory && e.normalizedName.startsWith('word/media/'),
  ).length

  const docEntry = reader.getEntry(DOCUMENT)
  if (!docEntry) {
    return { kind: 'docx', openingText: '', pageEstimate: 0, paragraphs: 0, imageCount }
  }

  const xml = recoverXml((await reader.readEntry(docEntry)).data).xml
  const { openingText, paragraphs, pageBreaks } = summarizeDocument(xml)
  // Estimate pages from explicit/rendered page breaks; at least 1 if there's any text.
  const pageEstimate = openingText.length === 0 && paragraphs === 0 ? 0 : pageBreaks + 1

  return { kind: 'docx', openingText, pageEstimate, paragraphs, imageCount }
}

interface DocSummary {
  openingText: string
  paragraphs: number
  pageBreaks: number
}

function summarizeDocument(xml: string): DocSummary {
  let opening = ''
  let paragraphs = 0
  let pageBreaks = 0
  let inText = false
  let done = false

  const parser = new SaxesParser({ fragment: true })
  parser.on('opentag', (tag: SaxesTag) => {
    const local = (tag.name.split(':').pop() ?? tag.name).toLowerCase()
    const attrs = tag.attributes as Record<string, string>
    if (local === 'p') paragraphs++
    else if (local === 't') inText = true
    else if (local === 'br' && (attrs['w:type'] ?? attrs['type']) === 'page') pageBreaks++
    else if (local === 'lastrenderedpagebreak') pageBreaks++
  })
  parser.on('text', (t: string) => {
    if (inText && !done) {
      opening += t
      if (opening.length >= MAX_OPENING) {
        opening = opening.slice(0, MAX_OPENING)
        done = true
      }
    }
  })
  parser.on('closetag', (tag: SaxesTag) => {
    const local = (tag.name.split(':').pop() ?? tag.name).toLowerCase()
    if (local === 't') inText = false
    else if (local === 'p' && opening.length > 0 && !done) opening += '\n'
  })
  parser.on('error', () => {})
  try {
    parser.write(xml)
    parser.close()
  } catch {
    /* tolerant */
  }
  return { openingText: opening.trim(), paragraphs, pageBreaks }
}
