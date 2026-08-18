import { describe, it, expect } from 'vitest'
import { BufferSource } from '../../src/core/zip/random-access'
import { ResilientZipReader } from '../../src/core/zip/resilient-zip-reader'
import { buildOpcModel } from '../../src/core/opc/opc-package'
import { resolveContentType } from '../../src/core/opc/content-types'
import { resolveTarget } from '../../src/core/opc/relationships'
import { makeValidXlsx } from '../../tools/fixtures/ooxml-samples'

describe('OPC package model (Phase 1)', () => {
  it('parses content types and resolves parts', async () => {
    const reader = await ResilientZipReader.open(new BufferSource(makeValidXlsx()))
    const model = await buildOpcModel(reader)

    expect(model.hasContentTypes).toBe(true)
    expect(model.contentTypes).not.toBeNull()
    expect(resolveContentType(model.contentTypes!, '/xl/workbook.xml')).toContain(
      'spreadsheetml.sheet.main',
    )
    // Resolved via a Default extension rule, not an Override.
    expect(resolveContentType(model.contentTypes!, '/xl/_rels/workbook.xml.rels')).toContain(
      'relationships+xml',
    )
  })

  it('parses the root relationship to the workbook', async () => {
    const reader = await ResilientZipReader.open(new BufferSource(makeValidXlsx()))
    const model = await buildOpcModel(reader)
    expect(model.rootRelationships.length).toBeGreaterThanOrEqual(1)
    const rel = model.rootRelationships.find((r) => r.target === 'xl/workbook.xml')
    expect(rel).toBeDefined()
    // Root rels targets resolve relative to the package root '/'.
    expect(resolveTarget('/', rel!.target)).toBe('/xl/workbook.xml')
  })

  it('lists every non-directory part with a resolved content type', async () => {
    const reader = await ResilientZipReader.open(new BufferSource(makeValidXlsx()))
    const model = await buildOpcModel(reader)
    const sheet = model.parts.find((p) => p.partName === '/xl/worksheets/sheet1.xml')
    expect(sheet).toBeDefined()
    expect(sheet!.contentType).toContain('worksheet+xml')
  })
})

describe('relationship target resolution (Phase 1, dev prompt §9)', () => {
  it('resolves relative, rooted, and parent targets on posix paths', () => {
    expect(resolveTarget('/xl/workbook.xml', 'worksheets/sheet1.xml')).toBe(
      '/xl/worksheets/sheet1.xml',
    )
    expect(resolveTarget('/xl/worksheets/sheet1.xml', '../media/image1.png')).toBe(
      '/xl/media/image1.png',
    )
    expect(resolveTarget('/xl/workbook.xml', '/customXml/item1.xml')).toBe('/customXml/item1.xml')
    expect(resolveTarget('/xl/workbook.xml', 'https://example.com/x')).toBe('https://example.com/x')
  })
})
