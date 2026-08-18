/**
 * Classify an XLSX ZIP entry into an engine category, and describe how severe
 * losing/damaging that category is. The severity drives the overall-status
 * aggregation (spec §27) and follows the spec's own examples (e.g. §14/§18: a
 * damaged chart is noted but the file is still "修復可能").
 */

export type ExcelCategory =
  | 'content-types'
  | 'root-rels'
  | 'workbook'
  | 'workbook-rels'
  | 'worksheet'
  | 'sharedStrings'
  | 'styles'
  | 'theme'
  | 'media'
  | 'chart'
  | 'comments'
  | 'table'
  | 'pivot'
  | 'vba'
  | 'rels'
  | 'other'

/** Severity of damage to a category for status aggregation. */
export type Severity =
  | 'structural' // losing this loses the ability to interpret the file
  | 'core-data' // user's actual content — losing it means real data loss
  | 'cosmetic' // regenerable/formatting — damage doesn't lower the verdict
  | 'optional' // extras (media/charts/comments) — noted, but not a downgrade

export function categorizeExcelPart(entryName: string): ExcelCategory {
  const n = entryName
  if (n === '[Content_Types].xml') return 'content-types'
  if (n === '_rels/.rels') return 'root-rels'
  if (n === 'xl/workbook.xml') return 'workbook'
  if (n === 'xl/_rels/workbook.xml.rels') return 'workbook-rels'
  if (/^xl\/worksheets\/sheet[^/]*\.xml$/.test(n)) return 'worksheet'
  if (n === 'xl/sharedStrings.xml') return 'sharedStrings'
  if (n === 'xl/styles.xml') return 'styles'
  if (n.startsWith('xl/theme/')) return 'theme'
  if (n.startsWith('xl/media/')) return 'media'
  if (n.startsWith('xl/charts/')) return 'chart'
  if (n.startsWith('xl/tables/')) return 'table'
  if (n.startsWith('xl/pivotTables/') || n.startsWith('xl/pivotCache/')) return 'pivot'
  if (n === 'xl/vbaProject.bin') return 'vba'
  if (n.endsWith('.rels')) return 'rels'
  if (/comments/i.test(n)) return 'comments'
  return 'other'
}

export function severityOf(category: ExcelCategory): Severity {
  switch (category) {
    case 'content-types':
    case 'workbook':
      return 'structural'
    case 'worksheet':
    case 'sharedStrings':
      return 'core-data'
    case 'styles':
    case 'theme':
    case 'root-rels':
    case 'workbook-rels':
    case 'rels':
      return 'cosmetic'
    default:
      return 'optional'
  }
}

/** Binary (non-XML) categories. */
export function isBinaryCategory(category: ExcelCategory): boolean {
  return category === 'vba' || category === 'media'
}
