// Write a matrix of valid + corrupted sample files to tests/fixtures/generated/
// for manual inspection. The automated tests corrupt in memory and do NOT need
// these. Dev/test only.
//
//   node tools/fixtures/generate-samples.mjs
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { makeValid, PART_NAMES } from './ooxml-samples.ts'
import { corrupt, ALL_PATTERNS } from '../corruptor/corruptor.ts'

const OUT_ROOT = join('tests', 'fixtures', 'generated')
const KINDS = ['xlsx', 'docx', 'pptx']

function partForKind(kind) {
  const names = PART_NAMES[kind]
  return (
    names.find((n) => n.endsWith('.xml') && n !== '[Content_Types].xml' && !n.includes('_rels/')) ??
    names[0]
  )
}

function main() {
  const validDir = join(OUT_ROOT, 'valid')
  const corruptDir = join(OUT_ROOT, 'corrupt')
  mkdirSync(validDir, { recursive: true })
  mkdirSync(corruptDir, { recursive: true })

  for (const kind of KINDS) {
    const valid = makeValid(kind)
    const validPath = join(validDir, `sample.${kind}`)
    writeFileSync(validPath, valid)
    console.log(`valid   ${validPath} (${valid.length} bytes)`)

    for (const pattern of ALL_PATTERNS) {
      const opts = { seed: 42, partName: partForKind(kind) }
      const broken = corrupt(valid, pattern, opts)
      const outPath = join(corruptDir, `sample.${kind}.${pattern}.${kind}`)
      writeFileSync(outPath, broken)
      console.log(`corrupt ${outPath} (${broken.length} bytes)`)
    }
  }
  console.log('\nDone. Files under', OUT_ROOT)
}

main()
