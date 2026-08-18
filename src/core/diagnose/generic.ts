import type { ResilientZipReader } from '../zip/resilient-zip-reader'
import { classifyBinaryPart, classifyXmlPart } from './classify'
import type { DiagnosisResult, OfficeFormat, OverallStatus, PartDiagnosis } from './types'

/**
 * Format-agnostic OPC diagnosis. Used for formats whose dedicated engine isn't
 * built yet (Word/PowerPoint arrive in Phase 6/7). It reports per-part health
 * and a conservative overall status without format-specific structural
 * knowledge — it never guesses.
 */
export async function diagnoseGeneric(
  reader: ResilientZipReader,
  format: OfficeFormat,
): Promise<DiagnosisResult> {
  const parts: PartDiagnosis[] = []
  for (const entry of reader.entries) {
    if (entry.isDirectory) continue
    const isXml = entry.normalizedName.endsWith('.xml') || entry.normalizedName.endsWith('.rels')
    const read = await reader.readEntry(entry)
    const c = isXml ? classifyXmlPart(read) : classifyBinaryPart(read)
    const diag: PartDiagnosis = {
      partName: '/' + entry.normalizedName,
      category: isXml ? 'xml' : 'binary',
      present: true,
      health: c.health,
      dataLoss: c.dataLoss,
      isXml,
      crcOk: read.crcOk,
      recoveredBytes: read.recoveredBytes,
      expectedBytes: read.expectedBytes,
      notes: read.notes,
    }
    if (isXml) diag.wellFormed = c.wellFormed ?? false
    parts.push(diag)
  }

  const d = reader.diagnosis
  const containerHealthy = d.strategy === 'central-directory' && d.centralDirectoryOk && !d.truncated
  const anyProblem = parts.some((p) => p.health !== 'ok')

  let overall: OverallStatus
  if (!anyProblem) {
    overall = containerHealthy ? 'healthy' : 'repairable'
  } else if (parts.some((p) => p.dataLoss)) {
    overall = 'partially-recoverable'
  } else {
    overall = 'repairable'
  }

  return { format, overall, container: reader.diagnosis, parts, warnings: reader.diagnosis.warnings }
}
