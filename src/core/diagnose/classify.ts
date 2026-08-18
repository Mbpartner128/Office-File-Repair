import type { EntryReadResult } from '../zip/resilient-zip-reader'
import { recoverXml, type XmlRecoveryResult } from '../xml/xml-recovery'
import type { PartHealth } from './types'

export interface PartClassification {
  health: PartHealth
  dataLoss: boolean
  wellFormed?: boolean
  recovery?: XmlRecoveryResult
}

/**
 * Classify an XML part's health from how it read back and how well it parses.
 * `dataLoss` is only true when actual content could not be recovered (truncation
 * or byte loss) — cosmetic issues (e.g. a stripped control char) are not data
 * loss, so they don't push a file into "一部救出可能".
 */
export function classifyXmlPart(read: EntryReadResult): PartClassification {
  if (read.recoveredBytes === 0) {
    return { health: 'damaged', dataLoss: true, wellFormed: false }
  }
  const recovery = recoverXml(read.data)
  const truncated = recovery.error !== undefined || recovery.unclosedTags.length > 0

  if (recovery.wellFormed && read.crcOk !== false) {
    return { health: 'ok', dataLoss: false, wellFormed: true, recovery }
  }
  if (recovery.wellFormed && read.crcOk === false) {
    // Parses cleanly but the bytes didn't match the recorded CRC.
    const loss = read.expectedBytes >= 0 && read.recoveredBytes < read.expectedBytes
    return { health: 'partial', dataLoss: loss, wellFormed: true, recovery }
  }
  // Not well-formed, but some content was salvaged.
  return { health: 'partial', dataLoss: truncated, wellFormed: false, recovery }
}

/** Classify a binary part (VBA project, media image) — no XML parse. */
export function classifyBinaryPart(read: EntryReadResult): PartClassification {
  if (read.recoveredBytes === 0) {
    return { health: 'damaged', dataLoss: true }
  }
  if (read.ok && read.crcOk !== false) {
    return { health: 'ok', dataLoss: false }
  }
  const loss = read.expectedBytes >= 0 && read.recoveredBytes < read.expectedBytes
  return { health: 'partial', dataLoss: loss }
}
