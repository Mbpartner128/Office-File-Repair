import type { ResilientZipReader } from './zip/resilient-zip-reader'
import type { OfficeFormat } from './diagnose/types'

/**
 * Detect the Office format from the package contents (not just the file
 * extension — a corrupt file may have the wrong extension, spec §10). We look
 * for each format's well-known main document part.
 */
export function detectFormat(reader: ResilientZipReader): OfficeFormat {
  if (reader.hasEntry('xl/workbook.xml')) return 'xlsx'
  if (reader.hasEntry('word/document.xml')) return 'docx'
  if (reader.hasEntry('ppt/presentation.xml')) return 'pptx'
  // Fall back to any part living under the format's directory (main part may be
  // the damaged one).
  const names = reader.entries.map((e) => e.normalizedName)
  if (names.some((n) => n.startsWith('xl/'))) return 'xlsx'
  if (names.some((n) => n.startsWith('word/'))) return 'docx'
  if (names.some((n) => n.startsWith('ppt/'))) return 'pptx'
  return 'unknown'
}
