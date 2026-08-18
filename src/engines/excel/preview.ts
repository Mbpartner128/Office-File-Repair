import { SaxesParser, type SaxesTag } from 'saxes'
import type { ResilientZipReader } from '../../core/zip/resilient-zip-reader'
import { recoverXml } from '../../core/xml/xml-recovery'
import { parseRelationships, resolveTarget } from '../../core/opc/relationships'
import type { ExcelPreview, ExcelSheetPreview } from '../../shared/preview'

const WORKBOOK = 'xl/workbook.xml'
const WORKBOOK_RELS = 'xl/_rels/workbook.xml.rels'
const SHARED_STRINGS = 'xl/sharedStrings.xml'
const MAX_SHEETS = 10
const MAX_SAMPLES = 8

/**
 * Extract a lightweight preview of an XLSX (spec §29): sheet names, row/column
 * counts, and a few sample cell values. This is read-only *interpretation* for
 * preview only (dev prompt §1) — it never rewrites anything and tolerates
 * damaged parts by parsing whatever recovered XML is available.
 */
export async function extractExcelPreview(reader: ResilientZipReader): Promise<ExcelPreview> {
  const sharedStrings = await readSharedStrings(reader)
  const sheets = await readWorkbookSheets(reader)

  const out: ExcelSheetPreview[] = []
  for (const sheet of sheets.slice(0, MAX_SHEETS)) {
    const entry = sheet.entryName ? reader.getEntry(sheet.entryName) : undefined
    if (!entry) {
      out.push({ name: sheet.name, rows: 0, cols: 0, sampleCells: [] })
      continue
    }
    const read = await reader.readEntry(entry)
    const xml = recoverXml(read.data).xml
    out.push({ name: sheet.name, ...summarizeSheet(xml, sharedStrings) })
  }
  return { kind: 'xlsx', sheets: out }
}

interface SheetRef {
  name: string
  entryName: string | null
}

async function readWorkbookSheets(reader: ResilientZipReader): Promise<SheetRef[]> {
  const wbEntry = reader.getEntry(WORKBOOK)
  if (!wbEntry) return []
  const wbXml = recoverXml((await reader.readEntry(wbEntry)).data).xml

  // rId → worksheet entry name
  const relTargets = new Map<string, string>()
  const relsEntry = reader.getEntry(WORKBOOK_RELS)
  if (relsEntry) {
    const relsData = (await reader.readEntry(relsEntry)).data
    for (const rel of parseRelationships(relsData)) {
      if (rel.type.endsWith('/worksheet')) {
        relTargets.set(rel.id, resolveTarget('/' + WORKBOOK, rel.target).replace(/^\//, ''))
      }
    }
  }

  const sheets: SheetRef[] = []
  const parser = new SaxesParser({ fragment: true })
  parser.on('opentag', (tag: SaxesTag) => {
    if ((tag.name.split(':').pop() ?? tag.name).toLowerCase() !== 'sheet') return
    const attrs = tag.attributes as Record<string, string>
    const name = attrs['name'] ?? attrs['Name'] ?? '(sheet)'
    const rid = attrs['r:id'] ?? attrs['r:Id'] ?? attrs['id']
    sheets.push({ name, entryName: rid ? (relTargets.get(rid) ?? null) : null })
  })
  parser.on('error', () => {})
  try {
    parser.write(wbXml)
    parser.close()
  } catch {
    /* tolerant */
  }
  return sheets
}

async function readSharedStrings(reader: ResilientZipReader): Promise<string[]> {
  const entry = reader.getEntry(SHARED_STRINGS)
  if (!entry) return []
  const xml = recoverXml((await reader.readEntry(entry)).data).xml

  const strings: string[] = []
  let inSi = false
  let inT = false
  let current = ''
  const parser = new SaxesParser({ fragment: true })
  parser.on('opentag', (tag: SaxesTag) => {
    const local = (tag.name.split(':').pop() ?? tag.name).toLowerCase()
    if (local === 'si') {
      inSi = true
      current = ''
    } else if (local === 't') {
      inT = true
    }
  })
  parser.on('text', (t: string) => {
    if (inSi && inT) current += t
  })
  parser.on('closetag', (tag: SaxesTag) => {
    const local = (tag.name.split(':').pop() ?? tag.name).toLowerCase()
    if (local === 't') inT = false
    else if (local === 'si') {
      strings.push(current)
      inSi = false
    }
  })
  parser.on('error', () => {})
  try {
    parser.write(xml)
    parser.close()
  } catch {
    /* tolerant */
  }
  return strings
}

interface SheetSummary {
  rows: number
  cols: number
  sampleCells: string[]
}

function summarizeSheet(xml: string, sharedStrings: string[]): SheetSummary {
  let rows = 0
  let maxCol = 0
  const samples: string[] = []

  let cellType = ''
  let inV = false
  let vBuf = ''

  const parser = new SaxesParser({ fragment: true })
  parser.on('opentag', (tag: SaxesTag) => {
    const local = (tag.name.split(':').pop() ?? tag.name).toLowerCase()
    const attrs = tag.attributes as Record<string, string>
    if (local === 'row') {
      rows++
    } else if (local === 'c') {
      cellType = attrs['t'] ?? ''
      const ref = attrs['r']
      if (ref) maxCol = Math.max(maxCol, columnIndex(ref))
    } else if (local === 'v') {
      inV = true
      vBuf = ''
    }
  })
  parser.on('text', (t: string) => {
    if (inV) vBuf += t
  })
  parser.on('closetag', (tag: SaxesTag) => {
    const local = (tag.name.split(':').pop() ?? tag.name).toLowerCase()
    if (local !== 'v') return
    inV = false
    if (samples.length >= MAX_SAMPLES) return
    let value = vBuf
    if (cellType === 's') {
      const idx = Number(vBuf)
      value = Number.isInteger(idx) ? (sharedStrings[idx] ?? '') : ''
    }
    if (value.trim() !== '') samples.push(value)
  })
  parser.on('error', () => {})
  try {
    parser.write(xml)
    parser.close()
  } catch {
    /* tolerant */
  }
  return { rows, cols: maxCol, sampleCells: samples }
}

/** Column index from a cell ref like "AB12" → 28. */
function columnIndex(ref: string): number {
  const letters = ref.replace(/[0-9]/g, '').toUpperCase()
  let n = 0
  for (const ch of letters) {
    const code = ch.charCodeAt(0)
    if (code < 65 || code > 90) continue
    n = n * 26 + (code - 64)
  }
  return n
}
