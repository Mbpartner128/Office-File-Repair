import type { ZipContainerDiagnosis } from '../zip/resilient-zip-reader'

/** Per-part health. Maps to the UI's ✓ / △ / × marks (spec §14, §45). */
export type PartHealth = 'ok' | 'partial' | 'damaged' | 'missing'

/**
 * Overall file status.
 *
 * Note on `fully-repairable` (spec §28): a file is only "完全修復可能" once it has
 * actually been rebuilt AND the rebuilt package passed validation. Diagnosis
 * alone (this phase) therefore NEVER returns `fully-repairable`; it returns
 * `healthy` / `repairable` / `partially-recoverable` / `unrepairable`. The
 * repair pipeline (Phase 4) upgrades a `repairable` result to `fully-repairable`
 * only after a successful validated rebuild.
 */
export type OverallStatus =
  | 'healthy' // §85 — no significant corruption; do not rebuild needlessly
  | 'fully-repairable' // §28 — reserved for post-validation (Phase 4)
  | 'repairable' // §27 修復可能
  | 'partially-recoverable' // §27 一部救出可能
  | 'unrepairable' // §27 修復困難

export type OfficeFormat = 'xlsx' | 'docx' | 'pptx' | 'unknown'

export interface PartDiagnosis {
  /** Logical OPC part name, leading '/', e.g. '/xl/worksheets/sheet1.xml'. */
  partName: string
  /** Engine category, e.g. 'worksheet', 'workbook', 'sharedStrings'. */
  category: string
  present: boolean
  health: PartHealth
  /**
   * True when recovery could not retrieve all of the part's data (truncation,
   * dropped rows, missing bytes). Distinct from cosmetic damage. Drives the
   * honest "一部救出可能" vs "修復可能" distinction — never overclaim (§28, §64-66).
   */
  dataLoss: boolean
  isXml: boolean
  wellFormed?: boolean
  crcOk?: boolean | null
  recoveredBytes?: number
  expectedBytes?: number
  notes: string[]
}

export interface DiagnosisResult {
  format: OfficeFormat
  overall: OverallStatus
  container: ZipContainerDiagnosis
  parts: PartDiagnosis[]
  warnings: string[]
}
