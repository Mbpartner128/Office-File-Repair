import type { DiagnosisResult, OverallStatus } from '../core/diagnose/types'
import type { ValidationResult } from '../validation/types'

export interface RepairReport {
  /** False when the file was healthy and deliberately not rebuilt (§85). */
  rebuilt: boolean
  /** Final status; only a validated rebuild with no loss earns `fully-repairable` (§28). */
  status: OverallStatus
  /** Parts carried into the output (entry names). */
  keptParts: string[]
  /** XML parts that were damaged and salvaged before transplanting. */
  recoveredParts: string[]
  /** Parts that could not be recovered and were dropped. */
  droppedParts: string[]
  /** Worksheet parts removed, with their <sheet> refs pruned. */
  droppedSheets: string[]
  validation: ValidationResult | null
  warnings: string[]
}

export interface RepairResult {
  diagnosis: DiagnosisResult
  report: RepairReport
  /** Rebuilt package bytes, or null when healthy (no rebuild) — never the original. */
  output: Uint8Array | null
}
