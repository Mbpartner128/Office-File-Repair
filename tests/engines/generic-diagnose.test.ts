import { describe, it, expect } from 'vitest'
import { BufferSource } from '../../src/core/zip/random-access'
import { ResilientZipReader } from '../../src/core/zip/resilient-zip-reader'
import { diagnoseGeneric } from '../../src/core/diagnose/generic'
import { detectFormat } from '../../src/core/detect'
import { makeValidDocx, makeValidPptx } from '../../tools/fixtures/ooxml-samples'
import { corrupt } from '../../tools/corruptor/corruptor'

async function open(bytes: Uint8Array) {
  return ResilientZipReader.open(new BufferSource(bytes))
}

describe('Generic OPC diagnosis (Phase 5 — docx/pptx until dedicated engines)', () => {
  it('detects and diagnoses a healthy DOCX', async () => {
    const reader = await open(makeValidDocx())
    expect(detectFormat(reader)).toBe('docx')
    const res = await diagnoseGeneric(reader, 'docx')
    expect(res.overall).toBe('healthy')
  })

  it('detects and diagnoses a healthy PPTX', async () => {
    const reader = await open(makeValidPptx())
    expect(detectFormat(reader)).toBe('pptx')
    const res = await diagnoseGeneric(reader, 'pptx')
    expect(res.overall).toBe('healthy')
  })

  it('flags data loss when a main part is truncated', async () => {
    const broken = corrupt(makeValidDocx(), 'truncate-part', {
      partName: 'word/document.xml',
      fraction: 0.5,
    })
    const reader = await open(broken)
    const res = await diagnoseGeneric(reader, 'docx')
    expect(res.overall).toBe('partially-recoverable')
  })
})
