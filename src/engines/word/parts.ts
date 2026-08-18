/**
 * Classify a DOCX ZIP entry into an engine category with a damage severity
 * (spec §18). document.xml is the content itself; styling parts are cosmetic;
 * headers/footers/comments/media are optional extras.
 */

export type WordCategory =
  | 'content-types'
  | 'root-rels'
  | 'document'
  | 'document-rels'
  | 'styles'
  | 'numbering'
  | 'settings'
  | 'fontTable'
  | 'theme'
  | 'header'
  | 'footer'
  | 'comments'
  | 'footnotes'
  | 'endnotes'
  | 'media'
  | 'vba'
  | 'rels'
  | 'other'

export type WordSeverity = 'structural' | 'core-data' | 'cosmetic' | 'optional'

export function categorizeWordPart(entryName: string): WordCategory {
  const n = entryName
  if (n === '[Content_Types].xml') return 'content-types'
  if (n === '_rels/.rels') return 'root-rels'
  if (n === 'word/document.xml') return 'document'
  if (n === 'word/_rels/document.xml.rels') return 'document-rels'
  if (n === 'word/styles.xml') return 'styles'
  if (n === 'word/numbering.xml') return 'numbering'
  if (n === 'word/settings.xml') return 'settings'
  if (n === 'word/fontTable.xml') return 'fontTable'
  if (n.startsWith('word/theme/')) return 'theme'
  if (/^word\/header\d*\.xml$/.test(n)) return 'header'
  if (/^word\/footer\d*\.xml$/.test(n)) return 'footer'
  if (n === 'word/comments.xml') return 'comments'
  if (n === 'word/footnotes.xml') return 'footnotes'
  if (n === 'word/endnotes.xml') return 'endnotes'
  if (n.startsWith('word/media/')) return 'media'
  if (n === 'word/vbaProject.bin') return 'vba'
  if (n.endsWith('.rels')) return 'rels'
  return 'other'
}

export function severityOf(category: WordCategory): WordSeverity {
  switch (category) {
    case 'content-types':
    case 'document':
      return 'structural'
    case 'styles':
    case 'numbering':
    case 'settings':
    case 'fontTable':
    case 'theme':
    case 'root-rels':
    case 'document-rels':
    case 'rels':
      return 'cosmetic'
    default:
      return 'optional'
  }
}

export function isBinaryCategory(category: WordCategory): boolean {
  return category === 'vba' || category === 'media'
}
