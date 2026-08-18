#!/usr/bin/env node
// Runnable wrapper around the (typed, tested) corruptor library. Dev/test only.
//
//   node tools/corruptor/cli.mjs <input> <pattern|all> [options]
//
// Options:
//   --out <path>     output file (or dir when pattern=all)
//   --part <name>    target ZIP entry for part-level patterns
//   --seed <n>       RNG seed
//   --count <n>      byte flips (flip-random-bytes)
//   --fraction <f>   portion removed (truncate-*)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import { corrupt, ALL_PATTERNS } from './corruptor.ts'

function main(argv) {
  const [input, pattern, ...rest] = argv
  if (!input || !pattern) {
    printUsage()
    process.exit(1)
  }

  const flags = parseFlags(rest)
  const opts = {}
  if (flags.part) opts.partName = flags.part
  if (flags.seed !== undefined) opts.seed = flags.seed
  if (flags.count !== undefined) opts.count = flags.count
  if (flags.fraction !== undefined) opts.fraction = flags.fraction

  const data = new Uint8Array(readFileSync(input))
  const ext = extname(input)
  const stem = basename(input, ext)

  if (pattern === 'all') {
    const outDir = flags.out ?? join(dirname(input), `${stem}.corrupted`)
    mkdirSync(outDir, { recursive: true })
    for (const p of ALL_PATTERNS) {
      const out = corrupt(data, p, opts)
      const outPath = join(outDir, `${stem}.${p}${ext}`)
      writeFileSync(outPath, out)
      console.log(`wrote ${outPath} (${out.length} bytes)`)
    }
    return
  }

  if (!ALL_PATTERNS.includes(pattern)) {
    console.error(`Unknown pattern: ${pattern}`)
    printUsage()
    process.exit(1)
  }

  const out = corrupt(data, pattern, opts)
  const outPath = flags.out ?? join(dirname(input), `${stem}.${pattern}${ext}`)
  writeFileSync(outPath, out)
  console.log(`wrote ${outPath} (${out.length} bytes)`)
}

function parseFlags(args) {
  const flags = {}
  for (let i = 0; i < args.length; i += 2) {
    const key = args[i]
    const value = args[i + 1]
    if (value === undefined) break
    switch (key) {
      case '--out':
        flags.out = value
        break
      case '--part':
        flags.part = value
        break
      case '--seed':
        flags.seed = Number(value)
        break
      case '--count':
        flags.count = Number(value)
        break
      case '--fraction':
        flags.fraction = Number(value)
        break
      default:
        console.error(`Unknown flag: ${key}`)
        process.exit(1)
    }
  }
  return flags
}

function printUsage() {
  console.log(
    [
      'Usage: node tools/corruptor/cli.mjs <input> <pattern|all> [options]',
      '',
      `Patterns: ${ALL_PATTERNS.join(', ')}`,
      '',
      'Options:',
      '  --out <path>      output file (or dir when pattern=all)',
      '  --part <name>     target ZIP entry for part-level patterns',
      '  --seed <n>        RNG seed',
      '  --count <n>       byte flips (flip-random-bytes)',
      '  --fraction <f>    portion removed (truncate-*)',
    ].join('\n'),
  )
}

main(process.argv.slice(2))
