/**
 * Classify a PPTX ZIP entry into an engine category with a damage severity
 * (spec §20). presentation.xml is structural; slides are the content; layouts/
 * masters/themes are cosmetic; media/notes/charts are optional extras. This
 * mirrors the Excel model (slides ↔ worksheets, presentation ↔ workbook).
 */

export type PptxCategory =
  | 'content-types'
  | 'root-rels'
  | 'presentation'
  | 'presentation-rels'
  | 'slide'
  | 'slideLayout'
  | 'slideMaster'
  | 'notesSlide'
  | 'notesMaster'
  | 'theme'
  | 'tableStyles'
  | 'presProps'
  | 'viewProps'
  | 'media'
  | 'chart'
  | 'vba'
  | 'rels'
  | 'other'

export type PptxSeverity = 'structural' | 'core-data' | 'cosmetic' | 'optional'

export function categorizePptxPart(entryName: string): PptxCategory {
  const n = entryName
  if (n === '[Content_Types].xml') return 'content-types'
  if (n === '_rels/.rels') return 'root-rels'
  if (n === 'ppt/presentation.xml') return 'presentation'
  if (n === 'ppt/_rels/presentation.xml.rels') return 'presentation-rels'
  if (/^ppt\/slides\/slide[^/]*\.xml$/.test(n)) return 'slide'
  if (n.startsWith('ppt/slideLayouts/')) return 'slideLayout'
  if (n.startsWith('ppt/slideMasters/')) return 'slideMaster'
  if (n.startsWith('ppt/notesSlides/')) return 'notesSlide'
  if (n.startsWith('ppt/notesMasters/')) return 'notesMaster'
  if (n.startsWith('ppt/theme/')) return 'theme'
  if (n === 'ppt/tableStyles.xml') return 'tableStyles'
  if (n === 'ppt/presProps.xml') return 'presProps'
  if (n === 'ppt/viewProps.xml') return 'viewProps'
  if (n.startsWith('ppt/media/')) return 'media'
  if (n.startsWith('ppt/charts/') || n.startsWith('ppt/embeddings/')) return 'chart'
  if (n === 'ppt/vbaProject.bin') return 'vba'
  if (n.endsWith('.rels')) return 'rels'
  return 'other'
}

export function severityOf(category: PptxCategory): PptxSeverity {
  switch (category) {
    case 'content-types':
    case 'presentation':
      return 'structural'
    case 'slide':
      return 'core-data'
    case 'slideLayout':
    case 'slideMaster':
    case 'notesMaster':
    case 'theme':
    case 'tableStyles':
    case 'presProps':
    case 'viewProps':
    case 'root-rels':
    case 'presentation-rels':
    case 'rels':
      return 'cosmetic'
    default:
      return 'optional'
  }
}

export function isBinaryCategory(category: PptxCategory): boolean {
  return category === 'vba' || category === 'media'
}
