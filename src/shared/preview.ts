/**
 * Pure, serializable types for file metadata and repair-preview data (spec §29).
 * Kept dependency-free so both the worker and the renderer can import them
 * without pulling in any runtime code.
 */

export interface FileInfo {
  path: string
  name: string
  ext: string
  size: number
  mtimeMs: number
}

export interface ExcelSheetPreview {
  name: string
  rows: number
  cols: number
  /** A handful of non-empty cell values, for a glance at the content. */
  sampleCells: string[]
}

export interface ExcelPreview {
  kind: 'xlsx'
  sheets: ExcelSheetPreview[]
}

export interface WordPreview {
  kind: 'docx'
  /** First lines of the body text (§29). */
  openingText: string
  /** Rough page count estimate (§29 "ページ数推定"). */
  pageEstimate: number
  paragraphs: number
  imageCount: number
}

export interface PptxPreview {
  kind: 'pptx'
  slideCount: number
  /** First text found on each slide, used as a title (§21/§29). */
  titles: string[]
}

export type PreviewResult = ExcelPreview | WordPreview | PptxPreview
