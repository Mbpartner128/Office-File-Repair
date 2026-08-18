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
import { diagnoseExcel } from './diagnose'

const WORKBOOK = 'xl/workbook.xml'
const WORKBOOK_RELS = 'xl/_rels/workbook.xml.rels'
const CONTENT_TYPES = '[Content_Types].xml'

/**
 * Repair an XLSX by transplanting surviving parts into a new package
 * (spec §15, dev prompt §1). Healthy files are NOT rebuilt (§85). Damaged parts
 * are dropped and every reference to them is pruned; the rebuilt package is then
 * re-validated (§76). The original file is never written — the caller receives
 * bytes to save as `名前_repaired.xlsx`.
 */
export async function repairExcel(
  reader: ResilientZipReader,
  existingDiagnosis?: DiagnosisResult,
): Promise<RepairResult> {
  const diagnosis = existingDiagnosis ?? (await diagnoseExcel(reader))

  // §85 — a healthy file is returned as-is; we do not rebuild needlessly.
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

  // Parts to drop: anything unrecoverable (damaged bytes or missing entirely).
  const droppedPartNames = new Set<string>() // leading '/'
  for (const p of diagnosis.parts) {
    if (p.health === 'damaged' || p.health === 'missing') droppedPartNames.add(p.partName)
  }

  // 1) Transplant surviving parts (verbatim if OK, salvaged XML if partial).
  const parts = new Map<string, Uint8Array>() // entryName → bytes
  const keptParts: string[] = []
  const recoveredParts: string[] = []

  for (const entry of reader.entries) {
    if (entry.isDirectory) continue
    const entryName = entry.normalizedName
    const partName = '/' + entryName
    if (droppedPartNames.has(partName)) continue
    if (entryName === CONTENT_TYPES) continue // regenerated below

    const health = healthByPart.get(partName)?.health ?? 'ok'
    const read = await reader.readEntry(entry)
    const isXml = entryName.endsWith('.xml') || entryName.endsWith('.rels')

    let bytes: Uint8Array
    if (health === 'partial' && isXml) {
      bytes = new TextEncoder().encode(recoverXml(read.data).xml)
      recoveredParts.push(entryName)
    } else {
      bytes = read.data // verbatim content bytes
    }
    parts.set(entryName, bytes)
    keptParts.push(entryName)
  }

  // 2) Prune references to dropped parts from the workbook and its rels.
  const droppedSheets = pruneReferences(parts, droppedPartNames)

  // 3) Regenerate [Content_Types].xml from the parts that actually survive.
  const originalCt = await readContentTypes(reader)
  const survivingPartNames = [...parts.keys()].map((n) => '/' + n)
  parts.set(CONTENT_TYPES, buildContentTypesXml(survivingPartNames, originalCt))

  // 4) Repackage.
  const output = writePackage(parts)

  // 5) Re-validate the rebuilt package (§76).
  const requiredParts = [CONTENT_TYPES, WORKBOOK]
  const validation = await validatePackage(output, { requiredParts })

  // 6) Final status — only a validated rebuild with zero loss is fully-repairable.
  const anyDataLoss =
    diagnosis.parts.some((p) => p.dataLoss) || droppedPartNames.size > 0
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
    droppedSheets,
    validation,
    warnings: diagnosis.warnings,
  }

  return { diagnosis, output, report }
}

/**
 * Remove <sheet> entries and <Relationship> entries that point at dropped parts.
 * Returns the list of dropped worksheet part names. Mutates `parts`.
 */
function pruneReferences(
  parts: Map<string, Uint8Array>,
  droppedPartNames: ReadonlySet<string>,
): string[] {
  const droppedSheets: string[] = []
  const relsBytes = parts.get(WORKBOOK_RELS)
  const workbookBytes = parts.get(WORKBOOK)
  if (!relsBytes || !workbookBytes) return droppedSheets // structural loss handled by validation

  // Map workbook relationships → which Ids point at dropped parts.
  const rels = parseRelationships(relsBytes)
  const dropRelIds = new Set<string>()
  for (const rel of rels) {
    if (rel.targetMode === 'External') continue
    const target = resolveTarget('/' + WORKBOOK, rel.target)
    if (droppedPartNames.has(target)) {
      dropRelIds.add(rel.id)
      if (rel.type.endsWith('/worksheet')) droppedSheets.push(target)
    }
  }
  if (dropRelIds.size === 0) return droppedSheets

  // Prune <sheet r:id="..."> from workbook.xml and <Relationship Id="..."> from rels.
  const wbXml = decodeXmlText(workbookBytes)
  const prunedWb = removeSelfClosingElements(wbXml, 'sheet', 'r:id', dropRelIds).xml
  parts.set(WORKBOOK, new TextEncoder().encode(prunedWb))

  const relsXml = decodeXmlText(relsBytes)
  const prunedRels = removeSelfClosingElements(relsXml, 'Relationship', 'Id', dropRelIds).xml
  parts.set(WORKBOOK_RELS, new TextEncoder().encode(prunedRels))

  return droppedSheets
}

async function readContentTypes(reader: ResilientZipReader) {
  const entry = reader.getEntry(CONTENT_TYPES)
  if (!entry) return null
  const read = await reader.readEntry(entry)
  if (read.data.length === 0) return null
  return parseContentTypes(read.data)
}
