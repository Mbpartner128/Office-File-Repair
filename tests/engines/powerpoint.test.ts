import { describe, it, expect } from 'vitest'
import { BufferSource } from '../../src/core/zip/random-access'
import { ResilientZipReader } from '../../src/core/zip/resilient-zip-reader'
import { diagnosePowerpoint } from '../../src/engines/powerpoint/diagnose'
import { repairPowerpoint } from '../../src/engines/powerpoint/repair'
import { extractPptxPreview } from '../../src/engines/powerpoint/preview'
import { detectFormat } from '../../src/core/detect'
import type { PartDiagnosis } from '../../src/core/diagnose/types'
import { makeValidPptx } from '../../tools/fixtures/ooxml-samples'
import { corrupt } from '../../tools/corruptor/corruptor'

async function open(bytes: Uint8Array) {
  return ResilientZipReader.open(new BufferSource(bytes))
}
function part(parts: PartDiagnosis[], ends: string): PartDiagnosis | undefined {
  return parts.find((p) => p.partName.endsWith(ends))
}

describe('PowerPoint diagnosis (Phase 7, §20-21)', () => {
  it('detects and diagnoses a healthy PPTX', async () => {
    const reader = await open(makeValidPptx())
    expect(detectFormat(reader)).toBe('pptx')
    const res = await diagnosePowerpoint(reader)
    expect(res.format).toBe('pptx')
    expect(res.overall).toBe('healthy')
    expect(res.overall).not.toBe('fully-repairable') // §28
  })

  it('a truncated slide → that slide partial, overall partially-recoverable', async () => {
    const broken = corrupt(makeValidPptx(), 'truncate-part', {
      partName: 'ppt/slides/slide1.xml',
      fraction: 0.5,
    })
    const res = await diagnosePowerpoint(await open(broken))
    expect(part(res.parts, 'ppt/slides/slide1.xml')?.health).toBe('partial')
    expect(res.overall).toBe('partially-recoverable')
  })

  it('damage confined to theme (cosmetic) stays repairable', async () => {
    const broken = corrupt(makeValidPptx(), 'truncate-part', {
      partName: 'ppt/theme/theme1.xml',
      fraction: 0.6,
    })
    const res = await diagnosePowerpoint(await open(broken))
    expect(res.overall).toBe('repairable')
  })
})

describe('PowerPoint preview (Phase 7, §29)', () => {
  it('reports slide count and slide titles', async () => {
    const preview = await extractPptxPreview(await open(makeValidPptx()))
    expect(preview.kind).toBe('pptx')
    expect(preview.slideCount).toBe(1)
    expect(preview.titles[0]).toBe('会社説明')
  })
})

describe('PowerPoint repair (Phase 7, §76 §85)', () => {
  it('does not rebuild a healthy file (§85)', async () => {
    const result = await repairPowerpoint(await open(makeValidPptx()))
    expect(result.report.rebuilt).toBe(false)
    expect(result.output).toBeNull()
  })

  it('rebuilds a smashed-container PPTX with no data loss → fully-repairable', async () => {
    const broken = corrupt(makeValidPptx(), 'smash-central-directory')
    const result = await repairPowerpoint(await open(broken))
    expect(result.report.validation?.valid).toBe(true)
    expect(result.report.status).toBe('fully-repairable')
    const out = await open(result.output!)
    expect((await diagnosePowerpoint(out)).overall).toBe('healthy')
  })

  it('drops a missing slide, pruning its sldId and rels', async () => {
    const broken = corrupt(makeValidPptx(), 'delete-part', { partName: 'ppt/slides/slide1.xml' })
    const result = await repairPowerpoint(await open(broken))
    expect(result.report.droppedSheets).toContain('/ppt/slides/slide1.xml')
    expect(result.report.validation?.valid).toBe(true)
    expect(result.report.status).toBe('partially-recoverable')
  })
})
