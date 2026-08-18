import type { ResilientZipReader } from '../../core/zip/resilient-zip-reader'
import type { DiagnosisResult, OverallStatus, PartDiagnosis } from '../../core/diagnose/types'
import { recoverXml, decodeXmlText } from '../../core/xml/xml-recovery'
import { removeSelfClosingElements } from '../../core/xml/edit-xml'
import { parseContentTypes } from '../../core/opc/content-types'
import { parseRelationships, resolveTarget } from '../../core/opc/relationships'
import { buildContentTypesXml } from '../../core/opc/build-content-types'
import { writePackage } from '../../core/export/package-writer'
import { validatePackage } from '../../validation/validate-package'
import type { RepairReport, RepairResult } from '../types'
import { diagnosePowerpoint } from './diagnose'

const PRESENTATION = 'ppt/presentation.xml'
const PRESENTATION_RELS = 'ppt/_rels/presentation.xml.rels'
const CONTENT_TYPES = '[Content_Types].xml'

/**
 * Repair a PPTX by transplanting surviving parts (spec §20–21, dev prompt §1).
 * Healthy files are not rebuilt (§85). Dropped slides have their
 * <p:sldId r:id> pruned from presentation.xml and their relationships removed;
 * the rebuilt package is re-validated (§76). The original is never written.
 */
export async function repairPowerpoint(
  reader: ResilientZipReader,
  existingDiagnosis?: DiagnosisResult,
): Promise<RepairResult> {
  const diagnosis = existingDiagnosis ?? (await diagnosePowerpoint(reader))

  if (diagnosis.overall === 'healthy') {
    return {
      diagnosis,
      output: null,
      report: {
        rebuilt: false,
        status: 'healthy',
        keptParts: [],
        recoveredParts: [],
        droppedParts: [],
        droppedSheets: [],
        validation: null,
        warnings: [],
      },
    }
  }

  const healthByPart = new Map<string, PartDiagnosis>()
  for (const p of diagnosis.parts) healthByPart.set(p.partName, p)

  const droppedPartNames = new Set<string>()
  for (const p of diagnosis.parts) {
    if (p.health === 'damaged' || p.health === 'missing') droppedPartNames.add(p.partName)
  }

  const parts = new Map<string, Uint8Array>()
  const keptParts: string[] = []
  const recoveredParts: string[] = []

  for (const entry of reader.entries) {
    if (entry.isDirectory) continue
    const entryName = entry.normalizedName
    const partName = '/' + entryName
    if (droppedPartNames.has(partName)) continue
    if (entryName === CONTENT_TYPES) continue

    const health = healthByPart.get(partName)?.health ?? 'ok'
    const read = await reader.readEntry(entry)
    const isXml = entryName.endsWith('.xml') || entryName.endsWith('.rels')

    let bytes: Uint8Array
    if (health === 'partial' && isXml) {
      bytes = new TextEncoder().encode(recoverXml(read.data).xml)
      recoveredParts.push(entryName)
    } else {
      bytes = read.data
    }
    parts.set(entryName, bytes)
    keptParts.push(entryName)
  }

  const droppedSlides = pruneReferences(parts, droppedPartNames)

  const originalCt = await readContentTypes(reader)
  const survivingPartNames = [...parts.keys()].map((n) => '/' + n)
  parts.set(CONTENT_TYPES, buildContentTypesXml(survivingPartNames, originalCt))

  const output = writePackage(parts)
  const validation = await validatePackage(output, { requiredParts: [CONTENT_TYPES, PRESENTATION] })

  const anyDataLoss = diagnosis.parts.some((p) => p.dataLoss) || droppedPartNames.size > 0
  const status: OverallStatus = !validation.valid
    ? 'unrepairable'
    : anyDataLoss
      ? 'partially-recoverable'
      : 'fully-repairable'

  const report: RepairReport = {
    rebuilt: true,
    status,
    keptParts,
    recoveredParts,
    droppedParts: [...droppedPartNames],
    droppedSheets: droppedSlides, // dropped slides, for reporting
    validation,
    warnings: diagnosis.warnings,
  }
  return { diagnosis, output, report }
}

/** Remove <p:sldId> and <Relationship> entries that point at dropped slides. */
function pruneReferences(
  parts: Map<string, Uint8Array>,
  droppedPartNames: ReadonlySet<string>,
): string[] {
  const droppedSlides: string[] = []
  const relsBytes = parts.get(PRESENTATION_RELS)
  const presBytes = parts.get(PRESENTATION)
  if (!relsBytes || !presBytes) return droppedSlides

  const rels = parseRelationships(relsBytes)
  const dropRelIds = new Set<string>()
  for (const rel of rels) {
    if (rel.targetMode === 'External') continue
    const target = resolveTarget('/' + PRESENTATION, rel.target)
    if (droppedPartNames.has(target)) {
      dropRelIds.add(rel.id)
      if (rel.type.endsWith('/slide')) droppedSlides.push(target)
    }
  }
  if (dropRelIds.size === 0) return droppedSlides

  const prunedPres = removeSelfClosingElements(decodeXmlText(presBytes), 'sldId', 'r:id', dropRelIds).xml
  parts.set(PRESENTATION, new TextEncoder().encode(prunedPres))

  const prunedRels = removeSelfClosingElements(
    decodeXmlText(relsBytes),
    'Relationship',
    'Id',
    dropRelIds,
  ).xml
  parts.set(PRESENTATION_RELS, new TextEncoder().encode(prunedRels))

  return droppedSlides
}

async function readContentTypes(reader: ResilientZipReader) {
  const entry = reader.getEntry(CONTENT_TYPES)
  if (!entry) return null
  const read = await reader.readEntry(entry)
  if (read.data.length === 0) return null
  return parseContentTypes(read.data)
}
