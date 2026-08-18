// Optional: generate "real" sample Office files using LibreOffice (soffice),
// as suggested by the spec (§83 test files can be produced with LibreOffice —
// free, no Microsoft Office required).
//
//   node tools/fixtures/generate-with-libreoffice.mjs
//
// This is NOT required by the test suite (the hermetic generator in
// ooxml-samples.ts is the default). If soffice is not installed, this script
// prints guidance and exits 0 so it never breaks a build.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { platform } from 'node:process'

function findSoffice() {
  const candidates = []
  if (platform === 'win32') {
    candidates.push(
      'C:/Program Files/LibreOffice/program/soffice.exe',
      'C:/Program Files (x86)/LibreOffice/program/soffice.exe',
    )
  } else if (platform === 'darwin') {
    candidates.push('/Applications/LibreOffice.app/Contents/MacOS/soffice')
  }
  candidates.push('soffice') // PATH fallback
  for (const c of candidates) {
    try {
      execFileSync(c, ['--version'], { stdio: 'ignore' })
      return c
    } catch {
      /* keep looking */
    }
  }
  return null
}

function main() {
  const soffice = findSoffice()
  const outDir = join('tests', 'fixtures', 'generated', 'real')
  if (!soffice) {
    console.log('LibreOffice (soffice) not found — skipping.')
    console.log('Install LibreOffice, or use: node tools/fixtures/generate-samples.mjs')
    process.exit(0)
  }

  mkdirSync(outDir, { recursive: true })

  // XLSX from a CSV seed.
  const csvPath = join(outDir, 'seed.csv')
  writeFileSync(csvPath, '商品,数量,金額\nりんご,3,300\nみかん,5,250\n合計,,550\n')
  convert(soffice, csvPath, 'xlsx', outDir)

  // DOCX from a text seed.
  const txtPath = join(outDir, 'seed.txt')
  writeFileSync(txtPath, '顧客一覧\nHello, world.\nこれは LibreOffice で生成したサンプルです。\n')
  convert(soffice, txtPath, 'docx', outDir)

  console.log('\nNote: PPTX requires an .odp source; generate one in LibreOffice Impress,')
  console.log('then: soffice --headless --convert-to pptx yourfile.odp --outdir', outDir)
}

function convert(soffice, src, to, outDir) {
  try {
    execFileSync(soffice, ['--headless', '--convert-to', to, '--outdir', outDir, src], {
      stdio: 'inherit',
    })
    console.log(`converted ${src} -> ${to}`)
  } catch (err) {
    console.warn(`conversion to ${to} failed:`, err?.message ?? err)
  }
}

main()
