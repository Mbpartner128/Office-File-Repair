import { BufferSource } from '../core/zip/random-access'
import { ResilientZipReader } from '../core/zip/resilient-zip-reader'
import { checkWellFormed, decodeXmlText } from '../core/xml/xml-recovery'
import { parseRelationships, resolveTarget } from '../core/opc/relationships'
import type { ValidationCheck, ValidationResult } from './types'

/**
 * Re-validate a rebuilt package (spec §76). Generating a file is not success —
 * we re-open the output and confirm it is structurally sound: valid ZIP, all
 * required parts present, every XML part well-formed, [Content_Types].xml
 * present, and every internal relationship resolves to an existing part.
 */
export interface ValidateOptions {
  /** ZIP entry names (no leading '/') that must be present. */
  requiredParts: string[]
}

export async function validatePackage(
  bytes: Uint8Array,
  opts: ValidateOptions,
): Promise<ValidationResult> {
  const checks: ValidationCheck[] = []
  const reader = await ResilientZipReader.open(new BufferSource(bytes))

  // 1) Valid ZIP: a well-formed output must read via the central directory.
  checks.push({
    name: 'zip-structure',
    ok: reader.diagnosis.strategy === 'central-directory' && reader.entries.length > 0,
    detail: reader.diagnosis.strategy,
  })

  // 2) Required parts present.
  for (const part of opts.requiredParts) {
    checks.push({ name: `required-part:${part}`, ok: reader.hasEntry(part) })
  }

  // 3) Every XML/rels part is well-formed.
  const badXml: string[] = []
  for (const entry of reader.entries) {
    if (entry.isDirectory) continue
    if (!entry.normalizedName.endsWith('.xml') && !entry.normalizedName.endsWith('.rels')) continue
    const read = await reader.readEntry(entry)
    if (!checkWellFormed(decodeXmlText(read.data)).ok) badXml.push(entry.normalizedName)
  }
  checks.push({
    name: 'xml-well-formed',
    ok: badXml.length === 0,
    detail: badXml.length ? badXml.join(', ') : undefined,
  })

  // 4) Content types present.
  checks.push({ name: 'content-types-present', ok: reader.hasEntry('[Content_Types].xml') })

  // 5) Internal relationships all resolve.
  const dangling: string[] = []
  for (const entry of reader.entries) {
    if (!entry.normalizedName.endsWith('.rels')) continue
    const read = await reader.readEntry(entry)
    const owner = relsOwner(entry.normalizedName)
    for (const rel of parseRelationships(read.data)) {
      if (rel.targetMode === 'External') continue
      const target = resolveTarget(owner, rel.target).replace(/^\//, '')
      if (!reader.hasEntry(target)) dangling.push(`${entry.normalizedName} → ${rel.target}`)
    }
  }
  checks.push({
    name: 'relationships-resolve',
    ok: dangling.length === 0,
    detail: dangling.length ? dangling.join('; ') : undefined,
  })

  await reader.close()
  return { valid: checks.every((c) => c.ok), checks }
}

/** Map a .rels part name to the part that owns it (its base for target resolution). */
function relsOwner(relsName: string): string {
  const idx = relsName.lastIndexOf('_rels/')
  if (idx < 0) return '/'
  const dir = relsName.slice(0, idx) // '' or 'xl/'
  const file = relsName.slice(idx + '_rels/'.length) // '.rels' or 'workbook.xml.rels'
  if (file === '.rels') return '/' + dir // package root or part-dir root
  return '/' + dir + file.replace(/\.rels$/, '')
}
