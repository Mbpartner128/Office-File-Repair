import { describe, it, expect } from 'vitest'
import { corrupt, ALL_PATTERNS, type CorruptOptions } from '../../tools/corruptor/corruptor'
import { makeValid, PART_NAMES, type OoxmlKind } from '../../tools/fixtures/ooxml-samples'
import { BufferSource } from '../../src/core/zip/random-access'
import { ResilientZipReader } from '../../src/core/zip/resilient-zip-reader'
import { recoverXml } from '../../src/core/xml/xml-recovery'
import { buildOpcModel } from '../../src/core/opc/opc-package'

const KINDS: OoxmlKind[] = ['xlsx', 'docx', 'pptx']

function contentPart(kind: OoxmlKind): string {
  return PART_NAMES[kind].find(
    (n) => n.endsWith('.xml') && n !== '[Content_Types].xml' && !n.includes('_rels/'),
  )!
}

/** Read every recovered entry — this must never throw either. */
async function readAll(reader: ResilientZipReader): Promise<void> {
  for (const entry of reader.entries) {
    const r = await reader.readEntry(entry)
    expect(r).toBeDefined()
  }
}

describe('corruptor × reader resilience (Phase 2, §83)', () => {
  for (const kind of KINDS) {
    for (const pattern of ALL_PATTERNS) {
      it(`${kind} / ${pattern}: opens without throwing and returns a result`, async () => {
        const opts: CorruptOptions = { seed: 7, partName: contentPart(kind) }
        const broken = corrupt(makeValid(kind), pattern, opts)
        const reader = await ResilientZipReader.open(new BufferSource(broken))
        expect(Array.isArray(reader.entries)).toBe(true)
        await readAll(reader)
        // The OPC model builder must also tolerate the damage.
        const model = await buildOpcModel(reader)
        expect(model).toBeDefined()
      })
    }
  }
})

describe('corruptor — container-level patterns (Phase 2)', () => {
  it('smash-central-directory forces the local-header-scan fallback', async () => {
    const broken = corrupt(makeValid('xlsx'), 'smash-central-directory')
    const reader = await ResilientZipReader.open(new BufferSource(broken))
    expect(reader.diagnosis.strategy).toBe('local-header-scan')
    expect(reader.listNames()).toContain('xl/workbook.xml')
  })

  it('truncate-tail still recovers early parts via local scan', async () => {
    const broken = corrupt(makeValid('xlsx'), 'truncate-tail', { fraction: 0.15 })
    const reader = await ResilientZipReader.open(new BufferSource(broken))
    expect(reader.entries.length).toBeGreaterThan(0)
  })

  it('is deterministic for a given seed', () => {
    const a = corrupt(makeValid('xlsx'), 'flip-random-bytes', { seed: 99, count: 50 })
    const b = corrupt(makeValid('xlsx'), 'flip-random-bytes', { seed: 99, count: 50 })
    expect(Buffer.from(a).equals(Buffer.from(b))).toBe(true)
  })

  it('survives a fuzz sweep of random byte flips (never throws)', async () => {
    for (let seed = 0; seed < 25; seed++) {
      const broken = corrupt(makeValid('xlsx'), 'flip-random-bytes', { seed, count: 80 })
      const reader = await ResilientZipReader.open(new BufferSource(broken))
      await readAll(reader)
    }
  })
})

describe('corruptor — part-level patterns (Phase 2)', () => {
  it('delete-part removes exactly the targeted worksheet, keeps the rest', async () => {
    const broken = corrupt(makeValid('xlsx'), 'delete-part', {
      partName: 'xl/worksheets/sheet1.xml',
    })
    const reader = await ResilientZipReader.open(new BufferSource(broken))
    expect(reader.hasEntry('xl/worksheets/sheet1.xml')).toBe(false)
    expect(reader.hasEntry('xl/worksheets/sheet2.xml')).toBe(true)
    expect(reader.hasEntry('xl/workbook.xml')).toBe(true)
  })

  it('truncate-part leaves a valid ZIP entry whose XML is no longer well-formed', async () => {
    const broken = corrupt(makeValid('xlsx'), 'truncate-part', {
      partName: 'xl/worksheets/sheet1.xml',
      fraction: 0.5,
    })
    const reader = await ResilientZipReader.open(new BufferSource(broken))
    const entry = reader.getEntry('xl/worksheets/sheet1.xml')
    expect(entry).toBeDefined()
    const read = await reader.readEntry(entry!)
    // The ZIP entry itself reads back cleanly (CRC ok) ...
    expect(read.ok).toBe(true)
    // ... but the XML content is truncated, which recovery must detect.
    const recovered = recoverXml(read.data)
    expect(recovered.wellFormed).toBe(false)
  })

  it('break-relationships damages a .rels part without breaking the container', async () => {
    const broken = corrupt(makeValid('xlsx'), 'break-relationships')
    const reader = await ResilientZipReader.open(new BufferSource(broken))
    // Container is still readable via the central directory.
    expect(reader.diagnosis.strategy).toBe('central-directory')
    const model = await buildOpcModel(reader)
    expect(model).toBeDefined()
  })
})
