import type { ResilientZipReader, ZipEntry } from '../../core/zip/resilient-zip-reader'
import { parseRelationships, resolveTarget } from '../../core/opc/relationships'
import { classifyBinaryPart, classifyXmlPart } from '../../core/diagnose/classify'
import type { DiagnosisResult, OverallStatus, PartDiagnosis } from '../../core/diagnose/types'
import { categorizeExcelPart, isBinaryCategory, severityOf, type ExcelCategory } from './parts'

const WORKBOOK_PART = 'xl/workbook.xml'
const WORKBOOK_RELS_PART = 'xl/_rels/workbook.xml.rels'
const CONTENT_TYPES_PART = '[Content_Types].xml'

interface EnrichedPart {
  diag: PartDiagnosis
  category: ExcelCategory
}

function isXmlName(name: string): boolean {
  return name.endsWith('.xml') || name.endsWith('.rels')
}

/**
 * Diagnose an XLSX package (spec §13–14). Reads every part, classifies its
 * health, detects parts that are referenced but missing, and aggregates a
 * four-state status (spec §27). Per §28 this never returns `fully-repairable`
 * — that verdict is earned only after a validated rebuild (Phase 4). Nothing is
 * written; no data is guessed or synthesized (§11/§16).
 */
export async function diagnoseExcel(reader: ResilientZipReader): Promise<DiagnosisResult> {
  const warnings: string[] = []
  const enriched: EnrichedPart[] = []

  // 1) Classify every present part.
  for (const entry of reader.entries) {
    if (entry.isDirectory) continue
    enriched.push(await classifyPresentPart(reader, entry))
  }

  // 2) Detect referenced-but-missing core parts (e.g. a deleted worksheet).
  const presentNames = new Set(enriched.map((e) => e.diag.partName))
  for (const missing of await findMissingCoreParts(reader, presentNames)) {
    enriched.push(missing)
  }

  const parts = enriched.map((e) => e.diag)
  const overall = aggregate(reader, enriched)

  return {
    format: 'xlsx',
    overall,
    container: reader.diagnosis,
    parts,
    warnings: [...warnings, ...reader.diagnosis.warnings],
  }
}

async function classifyPresentPart(reader: ResilientZipReader, entry: ZipEntry): Promise<EnrichedPart> {
  const category = categorizeExcelPart(entry.normalizedName)
  const read = await reader.readEntry(entry)
  const xml = isXmlName(entry.normalizedName) && !isBinaryCategory(category)
  const classification = xml ? classifyXmlPart(read) : classifyBinaryPart(read)

  const diag: PartDiagnosis = {
    partName: '/' + entry.normalizedName,
    category,
    present: true,
    health: classification.health,
    dataLoss: classification.dataLoss,
    isXml: xml,
    crcOk: read.crcOk,
    recoveredBytes: read.recoveredBytes,
    expectedBytes: read.expectedBytes,
    notes: read.notes,
  }
  if (xml) diag.wellFormed = classification.wellFormed ?? false
  return { diag, category }
}

/**
 * Find core parts that the package references but does not contain. We only
 * assert a part is "missing" when something actually points to it — we never
 * invent expectations.
 */
async function findMissingCoreParts(
  reader: ResilientZipReader,
  presentNames: Set<string>,
): Promise<EnrichedPart[]> {
  const missing: EnrichedPart[] = []

  // Workbook itself is always expected for an XLSX.
  if (!reader.hasEntry(WORKBOOK_PART)) {
    missing.push(missingPart('/' + WORKBOOK_PART, 'workbook'))
  }
  if (!reader.hasEntry(CONTENT_TYPES_PART)) {
    missing.push(missingPart('/' + CONTENT_TYPES_PART, 'content-types'))
  }

  // Worksheets declared in the workbook relationships.
  const relsEntry = reader.getEntry(WORKBOOK_RELS_PART)
  if (relsEntry) {
    const read = await reader.readEntry(relsEntry)
    if (read.data.length > 0) {
      for (const rel of parseRelationships(read.data)) {
        if (rel.targetMode === 'External') continue
        if (!rel.type.endsWith('/worksheet')) continue
        const partName = resolveTarget('/' + WORKBOOK_PART, rel.target)
        if (!presentNames.has(partName)) {
          missing.push(missingPart(partName, 'worksheet'))
        }
      }
    }
  }
  return missing
}

function missingPart(partName: string, category: ExcelCategory): EnrichedPart {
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

function isLost(p: PartDiagnosis): boolean {
  return p.health === 'missing' || p.health === 'damaged'
}

function aggregate(reader: ResilientZipReader, enriched: EnrichedPart[]): OverallStatus {
  const d = reader.diagnosis
  const containerHealthy =
    d.strategy === 'central-directory' && d.centralDirectoryOk && !d.truncated
  const anyProblem = enriched.some((e) => e.diag.health !== 'ok')

  if (!anyProblem) {
    // All parts fine. If the container itself was damaged it still needs
    // repackaging, so it is not "healthy" — but it is cleanly repairable.
    return containerHealthy ? 'healthy' : 'repairable'
  }

  const structuralLost = enriched.some(
    (e) => severityOf(e.category) === 'structural' && isLost(e.diag),
  )
  if (structuralLost) {
    const salvageableSheets = enriched.some(
      (e) => e.category === 'worksheet' && (e.diag.health === 'ok' || e.diag.health === 'partial'),
    )
    return salvageableSheets ? 'partially-recoverable' : 'unrepairable'
  }

  const coreDataLoss = enriched.some(
    (e) => severityOf(e.category) === 'core-data' && (isLost(e.diag) || e.diag.dataLoss),
  )
  if (coreDataLoss) return 'partially-recoverable'

  // Damage confined to cosmetic/optional parts, or partial recoveries with no
  // actual content loss → repairable (Phase 4 may upgrade to fully-repairable).
  return 'repairable'
}
