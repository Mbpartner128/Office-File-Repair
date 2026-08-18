import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createHash } from 'node:crypto'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { BufferSource, FileSource } from '../../src/core/zip/random-access'
import { ResilientZipReader } from '../../src/core/zip/resilient-zip-reader'
import { diagnoseExcel } from '../../src/engines/excel/diagnose'
import { repairExcel } from '../../src/engines/excel/repair'
import { repairedFileName } from '../../src/core/naming'
import { validatePackage } from '../../src/validation/validate-package'
import { makeValidXlsx } from '../../tools/fixtures/ooxml-samples'
import { corrupt } from '../../tools/corruptor/corruptor'

function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

async function openReader(bytes: Uint8Array): Promise<ResilientZipReader> {
  return ResilientZipReader.open(new BufferSource(bytes))
}

describe('Excel repair (Phase 4, §15 §76 §84-86)', () => {
  it('does NOT rebuild a healthy file (§85)', async () => {
    const reader = await openReader(makeValidXlsx())
    const result = await repairExcel(reader)
    expect(result.report.rebuilt).toBe(false)
    expect(result.report.status).toBe('healthy')
    expect(result.output).toBeNull()
  })

  it('rebuilds a smashed-container file with no data loss → fully-repairable (§28)', async () => {
    const broken = corrupt(makeValidXlsx(), 'smash-central-directory')
    const reader = await openReader(broken)
    const result = await repairExcel(reader)
    expect(result.report.rebuilt).toBe(true)
    expect(result.report.validation?.valid).toBe(true)
    expect(result.report.status).toBe('fully-repairable')
    expect(result.output).not.toBeNull()

    // The rebuilt file opens cleanly via the central directory and diagnoses healthy.
    const out = await openReader(result.output!)
    expect(out.diagnosis.strategy).toBe('central-directory')
    expect((await diagnoseExcel(out)).overall).toBe('healthy')
  })

  it('keeps good sheets and drops a missing one, pruning its refs (§86)', async () => {
    const broken = corrupt(makeValidXlsx(), 'delete-part', { partName: 'xl/worksheets/sheet2.xml' })
    const reader = await openReader(broken)
    const result = await repairExcel(reader)

    expect(result.report.status).toBe('partially-recoverable')
    expect(result.report.droppedSheets).toContain('/xl/worksheets/sheet2.xml')
    expect(result.report.validation?.valid).toBe(true)

    const out = await openReader(result.output!)
    expect(out.hasEntry('xl/worksheets/sheet1.xml')).toBe(true) // good sheet preserved
    expect(out.hasEntry('xl/worksheets/sheet2.xml')).toBe(false) // dropped
    // The workbook no longer references the dropped sheet (no dangling rels).
    expect(result.report.validation?.checks.find((c) => c.name === 'relationships-resolve')?.ok).toBe(
      true,
    )
  })

  it('salvages a truncated sheet as well-formed XML → partially-recoverable', async () => {
    const broken = corrupt(makeValidXlsx(), 'truncate-part', {
      partName: 'xl/worksheets/sheet1.xml',
      fraction: 0.5,
    })
    const reader = await openReader(broken)
    const result = await repairExcel(reader)
    expect(result.report.status).toBe('partially-recoverable')
    expect(result.report.recoveredParts).toContain('xl/worksheets/sheet1.xml')
    // Output is valid and its sheet1 XML is now well-formed.
    expect(result.report.validation?.valid).toBe(true)
    const out = await openReader(result.output!)
    expect(out.hasEntry('xl/worksheets/sheet1.xml')).toBe(true)
  })

  it('validation catches a package that is missing its workbook', async () => {
    const broken = corrupt(makeValidXlsx(), 'delete-part', { partName: 'xl/workbook.xml' })
    const result = await validatePackage(broken, {
      requiredParts: ['[Content_Types].xml', 'xl/workbook.xml'],
    })
    expect(result.valid).toBe(false)
    expect(result.checks.find((c) => c.name === 'required-part:xl/workbook.xml')?.ok).toBe(false)
  })
})

describe('Excel repair — original file is never modified (§84)', () => {
  let dir: string
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'ofr-'))
  })
  afterAll(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it('leaves the original file byte-for-byte unchanged (SHA-256)', async () => {
    const path = join(dir, '決算資料.xlsx')
    const original = corrupt(makeValidXlsx(), 'truncate-part', {
      partName: 'xl/worksheets/sheet1.xml',
      fraction: 0.4,
    })
    writeFileSync(path, original)
    const before = sha256(new Uint8Array(readFileSync(path)))

    // Repair reads the original READ-ONLY via FileSource.
    const src = await FileSource.open(path)
    const reader = await ResilientZipReader.open(src)
    const result = await repairExcel(reader)
    await reader.close()
    expect(result.output).not.toBeNull()

    const after = sha256(new Uint8Array(readFileSync(path)))
    expect(after).toBe(before)

    // Sanity: the repaired name follows the spec convention.
    expect(repairedFileName(path).endsWith('決算資料_repaired.xlsx')).toBe(true)
  })
})
