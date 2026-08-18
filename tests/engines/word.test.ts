import { describe, it, expect } from 'vitest'
import { BufferSource } from '../../src/core/zip/random-access'
import { ResilientZipReader } from '../../src/core/zip/resilient-zip-reader'
import { diagnoseWord } from '../../src/engines/word/diagnose'
import { repairWord } from '../../src/engines/word/repair'
import { extractWordPreview } from '../../src/engines/word/preview'
import { detectFormat } from '../../src/core/detect'
import type { PartDiagnosis } from '../../src/core/diagnose/types'
import { makeValidDocx } from '../../tools/fixtures/ooxml-samples'
import { corrupt } from '../../tools/corruptor/corruptor'

async function open(bytes: Uint8Array) {
  return ResilientZipReader.open(new BufferSource(bytes))
}
function part(parts: PartDiagnosis[], ends: string): PartDiagnosis | undefined {
  return parts.find((p) => p.partName.endsWith(ends))
}

describe('Word diagnosis (Phase 6, §18-19)', () => {
  it('detects and diagnoses a healthy DOCX', async () => {
    const reader = await open(makeValidDocx())
    expect(detectFormat(reader)).toBe('docx')
    const res = await diagnoseWord(reader)
    expect(res.format).toBe('docx')
    expect(res.overall).toBe('healthy')
    expect(res.overall).not.toBe('fully-repairable') // §28
  })

  it('a truncated document.xml → partially-recoverable (main content loss)', async () => {
    const broken = corrupt(makeValidDocx(), 'truncate-part', {
      partName: 'word/document.xml',
      fraction: 0.5,
    })
    const res = await diagnoseWord(await open(broken))
    expect(part(res.parts, 'word/document.xml')?.health).toBe('partial')
    expect(res.overall).toBe('partially-recoverable')
  })

  it('a missing document.xml → unrepairable (nothing to salvage)', async () => {
    const broken = corrupt(makeValidDocx(), 'delete-part', { partName: 'word/document.xml' })
    const res = await diagnoseWord(await open(broken))
    expect(res.overall).toBe('unrepairable')
  })

  it('damaged styles only (cosmetic) stays repairable', async () => {
    const broken = corrupt(makeValidDocx(), 'truncate-part', {
      partName: 'word/styles.xml',
      fraction: 0.6,
    })
    const res = await diagnoseWord(await open(broken))
    expect(res.overall).toBe('repairable')
  })
})

describe('Word preview (Phase 6, §29)', () => {
  it('extracts opening text, paragraph and image counts', async () => {
    const preview = await extractWordPreview(await open(makeValidDocx()))
    expect(preview.kind).toBe('docx')
    expect(preview.openingText).toContain('顧客一覧')
    expect(preview.paragraphs).toBeGreaterThanOrEqual(2)
    expect(preview.imageCount).toBe(0)
  })
})

describe('Word repair (Phase 6, §76 §85)', () => {
  it('does not rebuild a healthy file (§85)', async () => {
    const result = await repairWord(await open(makeValidDocx()))
    expect(result.report.rebuilt).toBe(false)
    expect(result.output).toBeNull()
  })

  it('rebuilds a smashed-container DOCX with no data loss → fully-repairable', async () => {
    const broken = corrupt(makeValidDocx(), 'smash-central-directory')
    const result = await repairWord(await open(broken))
    expect(result.report.validation?.valid).toBe(true)
    expect(result.report.status).toBe('fully-repairable')
    const out = await open(result.output!)
    expect((await diagnoseWord(out)).overall).toBe('healthy')
  })

  it('salvages a truncated document.xml → partially-recoverable, output valid', async () => {
    // Realistic truncation loses the tail; the root element and early content
    // survive (a 50% cut of the tiny fixture would remove the root tag itself).
    const broken = corrupt(makeValidDocx(), 'truncate-part', {
      partName: 'word/document.xml',
      fraction: 0.2,
    })
    const result = await repairWord(await open(broken))
    expect(result.report.recoveredParts).toContain('word/document.xml')
    expect(result.report.validation?.valid).toBe(true)
    expect(result.report.status).toBe('partially-recoverable')
  })
})
