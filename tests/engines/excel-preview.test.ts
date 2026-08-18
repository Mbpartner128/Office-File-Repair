import { describe, it, expect } from 'vitest'
import { BufferSource } from '../../src/core/zip/random-access'
import { ResilientZipReader } from '../../src/core/zip/resilient-zip-reader'
import { extractExcelPreview } from '../../src/engines/excel/preview'
import { makeValidXlsx } from '../../tools/fixtures/ooxml-samples'
import { corrupt } from '../../tools/corruptor/corruptor'

async function preview(bytes: Uint8Array) {
  const reader = await ResilientZipReader.open(new BufferSource(bytes))
  return extractExcelPreview(reader)
}

describe('Excel preview (Phase 5, §29)', () => {
  it('lists sheet names, row/col counts, and resolves shared-string samples', async () => {
    const p = await preview(makeValidXlsx())
    expect(p.kind).toBe('xlsx')
    expect(p.sheets.map((s) => s.name)).toEqual(['売上', 'Sheet2'])

    const sheet1 = p.sheets[0]!
    expect(sheet1.rows).toBe(2)
    expect(sheet1.cols).toBe(2) // columns A and B
    // A1 references shared string index 0 → '決算資料'
    expect(sheet1.sampleCells).toContain('決算資料')
    expect(sheet1.sampleCells).toContain('合計')
  })

  it('still previews what it can when a sheet is truncated', async () => {
    const broken = corrupt(makeValidXlsx(), 'truncate-part', {
      partName: 'xl/worksheets/sheet1.xml',
      fraction: 0.5,
    })
    const p = await preview(broken)
    // Sheet names still come from the (intact) workbook.
    expect(p.sheets.map((s) => s.name)).toContain('売上')
  })
})
