import type { ResilientZipReader, ZipEntry } from '../../core/zip/resilient-zip-reader'
import { parseRelationships, resolveTarget } from '../../core/opc/relationships'
import { classifyBinaryPart, classifyXmlPart } from '../../core/diagnose/classify'
import type { DiagnosisResult, OverallStatus, PartDiagnosis } from '../../core/diagnose/types'
import { categorizeWordPart, isBinaryCategory, type WordCategory } from './parts'

const DOCUMENT = 'word/document.xml'
const DOCUMENT_RELS = 'word/_rels/document.xml.rels'
const CONTENT_TYPES = '[Content_Types].xml'

interface EnrichedPart {
  diag: PartDiagnosis
  category: WordCategory
}

function isXmlName(name: string): boolean {
  return name.endsWith('.xml') || name.endsWith('.rels')
}

/**
 * Diagnose a DOCX package (spec §18–19). document.xml is the content; if it is
 * missing or unrecoverable the file is unrepairable. Partial content loss →
 * partially-recoverable. Damage to styling/optional parts is noted but the file
 * stays repairable (mirrors the spec's chart/optional pattern). Never guesses;
 * never returns fully-repairable (that is earned in a validated rebuild, §28).
 */
export async function diagnoseWord(reader: ResilientZipReader): Promise<DiagnosisResult> {
  const enriched: EnrichedPart[] = []
  for (const entry of reader.entries) {
    if (entry.isDirectory) continue
    enriched.push(await classifyPresentPart(reader, entry))
  }

  const presentNames = new Set(enriched.map((e) => e.diag.partName))
  for (const missing of await findMissingParts(reader, presentNames)) enriched.push(missing)

  return {
    format: 'docx',
    overall: aggregate(reader, enriched),
    container: reader.diagnosis,
    parts: enriched.map((e) => e.diag),
    warnings: reader.diagnosis.warnings,
  }
}

async function classifyPresentPart(reader: ResilientZipReader, entry: ZipEntry): Promise<EnrichedPart> {
  const category = categorizeWordPart(entry.normalizedName)
  const read = await reader.readEntry(entry)
  const xml = isXmlName(entry.normalizedName) && !isBinaryCategory(category)
  const c = xml ? classifyXmlPart(read) : classifyBinaryPart(read)

  const diag: PartDiagnosis = {
    partName: '/' + entry.normalizedName,
    category,
    present: true,
    health: c.health,
    dataLoss: c.dataLoss,
    isXml: xml,
    crcOk: read.crcOk,
    recoveredBytes: read.recoveredBytes,
    expectedBytes: read.expectedBytes,
    notes: read.notes,
  }
  if (xml) diag.wellFormed = c.wellFormed ?? false
  return { diag, category }
}

/** Flag document.xml / content-types and any relationship target that is absent. */
async function findMissingParts(
  reader: ResilientZipReader,
  presentNames: Set<string>,
): Promise<EnrichedPart[]> {
  const missing: EnrichedPart[] = []
  if (!reader.hasEntry(DOCUMENT)) missing.push(missingPart('/' + DOCUMENT, 'document'))
  if (!reader.hasEntry(CONTENT_TYPES)) missing.push(missingPart('/' + CONTENT_TYPES, 'content-types'))

  const relsEntry = reader.getEntry(DOCUMENT_RELS)
  if (relsEntry) {
    const read = await reader.readEntry(relsEntry)
    if (read.data.length > 0) {
      for (const rel of parseRelationships(read.data)) {
        if (rel.targetMode === 'External') continue
        const partName = resolveTarget('/' + DOCUMENT, rel.target)
        if (!presentNames.has(partName)) {
          missing.push(missingPart(partName, categorizeWordPart(partName.replace(/^\//, ''))))
        }
      }
    }
  }
  return missing
}

function missingPart(partName: string, category: WordCategory): EnrichedPart {
  return {
    category,
    diag: {
      partName,
      category,
      present: false,
      health: 'missing',
      dataLoss: true,
      isXml: partName.endsWith('.xml') || partName.endsWith('.rels'),
      notes: ['referenced by the package but not present'],
    },
  }
}

function aggregate(reader: ResilientZipReader, enriched: EnrichedPart[]): OverallStatus {
  const d = reader.diagnosis
  const containerHealthy = d.strategy === 'central-directory' && d.centralDirectoryOk && !d.truncated
  const anyProblem = enriched.some((e) => e.diag.health !== 'ok')
  if (!anyProblem) return containerHealthy ? 'healthy' : 'repairable'

  const doc = enriched.find((e) => e.category === 'document')
  // document.xml is the content: if it's gone or unreadable, nothing to salvage.
  if (!doc || doc.diag.health === 'missing' || doc.diag.health === 'damaged') return 'unrepairable'

  // Only loss of the main body content downgrades to partially-recoverable;
  // styling/optional damage is noted but the file stays repairable.
  if (doc.diag.dataLoss) return 'partially-recoverable'
  return 'repairable'
}
