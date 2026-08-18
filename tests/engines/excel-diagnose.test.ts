import { describe, it, expect } from 'vitest'
import { BufferSource } from '../../src/core/zip/random-access'
import { ResilientZipReader } from '../../src/core/zip/resilient-zip-reader'
import { diagnoseExcel } from '../../src/engines/excel/diagnose'
import { detectFormat } from '../../src/core/detect'
import type { PartDiagnosis } from '../../src/core/diagnose/types'
import { makeValidXlsx } from '../../tools/fixtures/ooxml-samples'
import { corrupt } from '../../tools/corruptor/corruptor'

async function diagnose(bytes: Uint8Array) {
  const reader = await ResilientZipReader.open(new BufferSource(bytes))
  return diagnoseExcel(reader)
}

function part(parts: PartDiagnosis[], nameEnds: string): PartDiagnosis | undefined {
  return parts.find((p) => p.partName.endsWith(nameEnds))
}

describe('Excel diagnosis (Phase 3, §13-14 §27-28)', () => {
  it('detects a clean file as healthy and does not flag damage (§85)', async () => {
    const res = await diagnose(makeValidXlsx())
    expect(res.format).toBe('xlsx')
    expect(res.overall).toBe('healthy')
    expect(res.parts.every((p) => p.health === 'ok')).toBe(true)
    expect(res.parts.some((p) => p.category === 'workbook')).toBe(true)
  })

  it('never returns fully-repairable from diagnosis alone (§28)', async () => {
    const res = await diagnose(makeValidXlsx())
    expect(res.overall).not.toBe('fully-repairable')
  })

  it('a truncated worksheet → that sheet partial with data loss, overall partially-recoverable', async () => {
    const broken = corrupt(makeValidXlsx(), 'truncate-part', {
      partName: 'xl/worksheets/sheet1.xml',
      fraction: 0.5,
    })
    const res = await diagnose(broken)
    const sheet1 = part(res.parts, 'worksheets/sheet1.xml')
    expect(sheet1?.category).toBe('worksheet')
    expect(sheet1?.health).toBe('partial')
    expect(sheet1?.dataLoss).toBe(true)
    // workbook still fine
    expect(part(res.parts, 'xl/workbook.xml')?.health).toBe('ok')
    expect(res.overall).toBe('partially-recoverable')
  })

  it('a deleted worksheet is reported as missing (referenced but absent)', async () => {
    const broken = corrupt(makeValidXlsx(), 'delete-part', {
      partName: 'xl/worksheets/sheet2.xml',
    })
    const res = await diagnose(broken)
    const sheet2 = part(res.parts, 'worksheets/sheet2.xml')
    expect(sheet2).toBeDefined()
    expect(sheet2?.present).toBe(false)
    expect(sheet2?.health).toBe('missing')
    expect(res.overall).toBe('partially-recoverable')
  })

  it('damage confined to styles (cosmetic) stays repairable, not downgraded', async () => {
    const broken = corrupt(makeValidXlsx(), 'truncate-part', {
      partName: 'xl/styles.xml',
      fraction: 0.6,
    })
    const res = await diagnose(broken)
    expect(part(res.parts, 'xl/styles.xml')?.health).toBe('partial')
    // core data intact → still repairable
    expect(res.overall).toBe('repairable')
  })

  it('a damaged workbook with salvageable sheets → partially-recoverable', async () => {
    const broken = corrupt(makeValidXlsx(), 'truncate-part', {
      partName: 'xl/workbook.xml',
      fraction: 0.7,
    })
    const res = await diagnose(broken)
    expect(part(res.parts, 'xl/workbook.xml')?.health).toBe('partial')
    // worksheets themselves are still readable
    expect(part(res.parts, 'worksheets/sheet1.xml')?.health).toBe('ok')
    expect(['partially-recoverable', 'repairable']).toContain(res.overall)
  })

  it('a smashed container with intact parts needs repackaging → repairable (not healthy)', async () => {
    const broken = corrupt(makeValidXlsx(), 'smash-central-directory')
    const reader = await ResilientZipReader.open(new BufferSource(broken))
    expect(reader.diagnosis.strategy).toBe('local-header-scan')
    const res = await diagnoseExcel(reader)
    expect(res.overall).toBe('repairable')
  })

  it('detectFormat recognizes xlsx by content, not extension', async () => {
    const reader = await ResilientZipReader.open(new BufferSource(makeValidXlsx()))
    expect(detectFormat(reader)).toBe('xlsx')
  })
})
