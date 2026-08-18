import { stat } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import { FileSource } from '../core/zip/random-access'
import { ResilientZipReader } from '../core/zip/resilient-zip-reader'
import { detectFormat } from '../core/detect'
import { diagnoseGeneric } from '../core/diagnose/generic'
import { diagnoseExcel } from '../engines/excel/diagnose'
import { extractExcelPreview } from '../engines/excel/preview'
import { diagnoseWord } from '../engines/word/diagnose'
import { extractWordPreview } from '../engines/word/preview'
import { diagnosePowerpoint } from '../engines/powerpoint/diagnose'
import { extractPptxPreview } from '../engines/powerpoint/preview'
import type { DiagnoseResponse } from '../shared/worker-protocol'
import type { DiagnosisResult } from '../core/diagnose/types'
import type { PreviewResult } from '../shared/preview'

/**
 * Diagnose one file by path. Runs entirely in the worker: opens the file
 * READ-ONLY, detects the format, diagnoses, and (for XLSX) extracts a preview.
 * Returns JSON only — the file's bytes never leave the worker (dev prompt §6).
 */
export async function diagnoseFile(path: string): Promise<DiagnoseResponse> {
  const st = await stat(path)
  const src = await FileSource.open(path)
  const reader = await ResilientZipReader.open(src)
  try {
    const format = detectFormat(reader)
    let diagnosis: DiagnosisResult
    let preview: PreviewResult | null = null
    if (format === 'xlsx') {
      diagnosis = await diagnoseExcel(reader)
      preview = await extractExcelPreview(reader)
    } else if (format === 'docx') {
      diagnosis = await diagnoseWord(reader)
      preview = await extractWordPreview(reader)
    } else if (format === 'pptx') {
      diagnosis = await diagnosePowerpoint(reader)
      preview = await extractPptxPreview(reader)
    } else {
      diagnosis = await diagnoseGeneric(reader, format)
    }

    return {
      fileInfo: {
        path,
        name: basename(path),
        ext: extname(path),
        size: st.size,
        mtimeMs: st.mtimeMs,
      },
      diagnosis,
      preview,
    }
  } finally {
    await reader.close()
  }
}
