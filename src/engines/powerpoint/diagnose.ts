import type { ResilientZipReader, ZipEntry } from '../../core/zip/resilient-zip-reader'
import { parseRelationships, resolveTarget } from '../../core/opc/relationships'
import { classifyBinaryPart, classifyXmlPart } from '../../core/diagnose/classify'
import type { DiagnosisResult, OverallStatus, PartDiagnosis } from '../../core/diagnose/types'
import { categorizePptxPart, isBinaryCategory, severityOf, type PptxCategory } from './parts'

const PRESENTATION = 'ppt/presentation.xml'
const PRESENTATION_RELS = 'ppt/_rels/presentation.xml.rels'
const CONTENT_TYPES = '[Content_Types].xml'

interface EnrichedPart {
  diag: PartDiagnosis
  category: PptxCategory
}

function isXmlName(name: string): boolean {
  return name.endsWith('.xml') || name.endsWith('.rels')
}

/**
 * Diagnose a PPTX package (spec §20–21). Mirrors the Excel model: presentation
 * is structural, slides are the content. A damaged/missing presentation with
 * salvageable slides → partially-recoverable; slide loss → partially-recoverable;
 * cosmetic/optional damage stays repairable. Never guesses; never returns
 * fully-repairable (earned only in a validated rebuild, §28).
 */
export async function diagnosePowerpoint(reader: ResilientZipReader): Promise<DiagnosisResult> {
  const enriched: EnrichedPart[] = []
  for (const entry of reader.entries) {
    if (entry.isDirectory) continue
    enriched.push(await classifyPresentPart(reader, entry))
  }

  const presentNames = new Set(enriched.map((e) => e.diag.partName))
  for (const missing of await findMissingParts(reader, presentNames)) enriched.push(missing)

  return {
    format: 'pptx',
    overall: aggregate(reader, enriched),
    container: reader.diagnosis,
    parts: enriched.map((e) => e.diag),
    warnings: reader.diagnosis.warnings,
  }
}

async function classifyPresentPart(reader: ResilientZipReader, entry: ZipEntry): Promise<EnrichedPart> {
  const category = categorizePptxPart(entry.normalizedName)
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

async function findMissingParts(
  reader: ResilientZipReader,
  presentNames: Set<string>,
): Promise<EnrichedPart[]> {
  const missing: EnrichedPart[] = []
  if (!reader.hasEntry(PRESENTATION)) missing.push(missingPart('/' + PRESENTATION, 'presentation'))
  if (!reader.hasEntry(CONTENT_TYPES)) missing.push(missingPart('/' + CONTENT_TYPES, 'content-types'))

  const relsEntry = reader.getEntry(PRESENTATION_RELS)
  if (relsEntry) {
    const read = await reader.readEntry(relsEntry)
    if (read.data.length > 0) {
      for (const rel of parseRelationships(read.data)) {
        if (rel.targetMode === 'External') continue
        if (!rel.type.endsWith('/slide')) continue
        const partName = resolveTarget('/' + PRESENTATION, rel.target)
        if (!presentNames.has(partName)) missing.push(missingPart(partName, 'slide'))
      }
    }
  }
  return missing
}

function missingPart(partName: string, category: PptxCategory): EnrichedPart {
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
  const containerHealthy = d.strategy === 'central-directory' && d.centralDirectoryOk && !d.truncated
  const anyProblem = enriched.some((e) => e.diag.health !== 'ok')
  if (!anyProblem) return containerHealthy ? 'healthy' : 'repairable'

  const structuralLost = enriched.some(
    (e) => severityOf(e.category) === 'structural' && isLost(e.diag),
  )
  if (structuralLost) {
    const salvageableSlides = enriched.some(
      (e) => e.category === 'slide' && (e.diag.health === 'ok' || e.diag.health === 'partial'),
    )
    return salvageableSlides ? 'partially-recoverable' : 'unrepairable'
  }

  const coreDataLoss = enriched.some(
    (e) => severityOf(e.category) === 'core-data' && (isLost(e.diag) || e.diag.dataLoss),
  )
  if (coreDataLoss) return 'partially-recoverable'
  return 'repairable'
}
