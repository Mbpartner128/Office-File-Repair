import { describe, it, expect } from 'vitest'
import { BufferSource } from '../../src/core/zip/random-access'
import { ResilientZipReader } from '../../src/core/zip/resilient-zip-reader'
import { decodeXmlText } from '../../src/core/xml/xml-recovery'
import { makeValidXlsx, PART_NAMES } from '../../tools/fixtures/ooxml-samples'
import { buildStoredZip, smashEocd } from '../helpers/zip-builder'

const XLSX_PART_NAMES = PART_NAMES.xlsx

describe('ResilientZipReader — central directory (Phase 1)', () => {
  it('enumerates all parts of a valid XLSX', async () => {
    const reader = await ResilientZipReader.open(new BufferSource(makeValidXlsx()))
    const names = reader.listNames().sort()
    expect(names).toEqual([...XLSX_PART_NAMES].sort())
    expect(reader.diagnosis.strategy).toBe('central-directory')
    expect(reader.diagnosis.centralDirectoryOk).toBe(true)
    expect(reader.diagnosis.recoveredEntryCount).toBe(XLSX_PART_NAMES.length)
  })

  it('reads and decompresses a part correctly (CRC verified)', async () => {
    const reader = await ResilientZipReader.open(new BufferSource(makeValidXlsx()))
    const entry = reader.getEntry('xl/workbook.xml')
    expect(entry).toBeDefined()
    const read = await reader.readEntry(entry!)
    expect(read.ok).toBe(true)
    expect(read.crcOk).toBe(true)
    expect(decodeXmlText(read.data)).toContain('<workbook')
  })

  it('finds an entry regardless of a leading slash', async () => {
    const reader = await ResilientZipReader.open(new BufferSource(makeValidXlsx()))
    expect(reader.hasEntry('/xl/styles.xml')).toBe(true)
    expect(reader.hasEntry('xl/styles.xml')).toBe(true)
  })
})

describe('ResilientZipReader — Japanese entry names (Phase 1, dev prompt §8)', () => {
  it('decodes a CP932 (Shift-JIS) name when GPF bit 11 is clear', async () => {
    const zip = buildStoredZip([
      { name: '決算資料/シート.xml', data: '<x/>', utf8: false },
      { name: '株式会社㈱髙.txt', data: 'hello', utf8: false },
    ])
    const reader = await ResilientZipReader.open(new BufferSource(zip))
    const jp = reader.getEntry('決算資料/シート.xml')
    expect(jp).toBeDefined()
    expect(jp!.nameEncoding).toBe('cp932')
    expect(jp!.name).toBe('決算資料/シート.xml')

    const jp2 = reader.getEntry('株式会社㈱髙.txt')
    expect(jp2).toBeDefined()
    expect(jp2!.name).toBe('株式会社㈱髙.txt')
  })

  it('decodes a UTF-8 name when GPF bit 11 is set', async () => {
    const zip = buildStoredZip([{ name: 'テスト表.xml', data: '<x/>', utf8: true }])
    const reader = await ResilientZipReader.open(new BufferSource(zip))
    const entry = reader.getEntry('テスト表.xml')
    expect(entry).toBeDefined()
    expect(entry!.nameEncoding).toBe('utf-8')
    expect(entry!.name).toBe('テスト表.xml')
  })
})

describe('ResilientZipReader — resilience (Phase 1, dev prompt §2)', () => {
  it('falls back to local-header scan when the central directory is unreadable', async () => {
    const broken = smashEocd(makeValidXlsx())
    const reader = await ResilientZipReader.open(new BufferSource(broken))
    // No exception; still recovers the parts via signature scan.
    expect(reader.diagnosis.strategy).toBe('local-header-scan')
    const names = reader.listNames().sort()
    expect(names).toEqual([...XLSX_PART_NAMES].sort())
  })

  it('still reads part data after falling back to local scan', async () => {
    const broken = smashEocd(makeValidXlsx())
    const reader = await ResilientZipReader.open(new BufferSource(broken))
    const entry = reader.getEntry('xl/workbook.xml')
    expect(entry).toBeDefined()
    const read = await reader.readEntry(entry!)
    expect(decodeXmlText(read.data)).toContain('<workbook')
  })

  it('returns an empty part list without throwing on total garbage', async () => {
    const garbage = new Uint8Array(1024).fill(0x7a)
    const reader = await ResilientZipReader.open(new BufferSource(garbage))
    expect(reader.entries).toHaveLength(0)
  })
})
