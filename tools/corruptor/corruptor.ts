import { unzipSync, zipSync } from 'fflate'

/**
 * File corruptor for the test suite (spec §83). Given a valid OOXML file it
 * produces a deterministically-damaged copy. Two families of damage:
 *
 *  - Container-level (raw bytes): smash the central directory, truncate the
 *    tail, or flip random bytes. These test the fault-tolerant ZIP reader.
 *  - Part-level (via unzip → mutate → rezip): delete a part, truncate a part's
 *    XML, garble a part's XML, or break a relationships part. The archive stays
 *    a valid ZIP but a specific part is damaged — these test XML recovery and
 *    part-level diagnosis.
 *
 * NOTE: this is a dev/test tool, not the shipping app, so reading whole files is
 * fine here. The app's runtime reader still uses streaming/random access.
 */

export type CorruptionPattern =
  | 'smash-central-directory'
  | 'truncate-tail'
  | 'flip-random-bytes'
  | 'delete-part'
  | 'truncate-part'
  | 'corrupt-part-xml'
  | 'break-relationships'

export interface CorruptOptions {
  /** Deterministic seed for the RNG-based patterns. */
  seed?: number
  /** Target ZIP entry name for part-level patterns. */
  partName?: string
  /** Portion (0..1) to remove for truncate-tail / truncate-part. */
  fraction?: number
  /** Number of byte flips for flip-random-bytes. */
  count?: number
}

export const ALL_PATTERNS: CorruptionPattern[] = [
  'smash-central-directory',
  'truncate-tail',
  'flip-random-bytes',
  'delete-part',
  'truncate-part',
  'corrupt-part-xml',
  'break-relationships',
]

const DEFAULT_SEED = 0xc0ffee

/** mulberry32 — small deterministic PRNG so corrupted fixtures are reproducible. */
function makeRng(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296
  }
}

export function corrupt(
  input: Uint8Array,
  pattern: CorruptionPattern,
  opts: CorruptOptions = {},
): Uint8Array {
  switch (pattern) {
    case 'smash-central-directory':
      return smashCentralDirectory(input)
    case 'truncate-tail':
      return truncateTail(input, opts.fraction ?? 0.05)
    case 'flip-random-bytes':
      return flipRandomBytes(input, opts.count ?? 32, opts.seed ?? DEFAULT_SEED)
    case 'delete-part':
      return mutatePart(input, opts.partName, () => null)
    case 'truncate-part':
      return mutatePart(input, opts.partName, (data) =>
        data.subarray(0, Math.max(1, Math.floor(data.length * (1 - (opts.fraction ?? 0.5))))),
      )
    case 'corrupt-part-xml':
      return mutatePart(input, opts.partName, (data) => garble(data, opts.seed ?? DEFAULT_SEED))
    case 'break-relationships':
      return mutatePart(
        input,
        opts.partName ?? firstRelsPart(input),
        (data) => data.subarray(0, Math.max(1, Math.floor(data.length * 0.4))),
      )
  }
}

// --- container-level ------------------------------------------------------

function smashCentralDirectory(input: Uint8Array): Uint8Array {
  const out = input.slice()
  // Corrupt the EOCD signature so central-directory discovery fails and the
  // reader must fall back to the local-header scan.
  for (let i = out.length - 22; i >= 0; i--) {
    if (out[i] === 0x50 && out[i + 1] === 0x4b && out[i + 2] === 0x05 && out[i + 3] === 0x06) {
      out[i] = 0x00
      break
    }
  }
  // Also corrupt the first central-directory header signature, if present.
  for (let i = 0; i + 4 <= out.length; i++) {
    if (out[i] === 0x50 && out[i + 1] === 0x4b && out[i + 2] === 0x01 && out[i + 3] === 0x02) {
      out[i + 1] = 0x00
      break
    }
  }
  return out
}

function truncateTail(input: Uint8Array, fraction: number): Uint8Array {
  const keep = Math.max(1, Math.floor(input.length * (1 - fraction)))
  return input.slice(0, keep)
}

function flipRandomBytes(input: Uint8Array, count: number, seed: number): Uint8Array {
  const out = input.slice()
  if (out.length === 0) return out
  const rng = makeRng(seed)
  for (let i = 0; i < count; i++) {
    const pos = Math.floor(rng() * out.length)
    const mask = (Math.floor(rng() * 255) + 1) & 0xff
    out[pos] = ((out[pos] ?? 0) ^ mask) & 0xff
  }
  return out
}

// --- part-level -----------------------------------------------------------

/**
 * Unzip, apply `fn` to the named part (return null to delete it), and rezip.
 * Requires the input to be a readable ZIP (our valid fixtures always are).
 */
function mutatePart(
  input: Uint8Array,
  partName: string | undefined,
  fn: (data: Uint8Array) => Uint8Array | null,
): Uint8Array {
  const files = unzipSync(input)
  const target = partName ?? firstContentPart(files)
  if (!(target in files)) {
    throw new Error(`corruptor: part not found: ${target}`)
  }
  const current = files[target] as Uint8Array
  const next = fn(current)
  if (next === null) {
    delete files[target]
  } else {
    // Copy into a fresh ArrayBuffer-backed array to satisfy fflate's typing.
    files[target] = new Uint8Array(next)
  }
  return zipSync(files)
}

function garble(data: Uint8Array, seed: number): Uint8Array {
  // Inject an unclosed tag and an illegal control char, then flip a few bytes —
  // enough to make the XML not well-formed while keeping the entry a valid ZIP.
  const rng = makeRng(seed)
  const out = data.slice()
  for (let i = 0; i < Math.min(8, out.length); i++) {
    const pos = Math.floor(rng() * out.length)
    out[pos] = ((out[pos] ?? 0) ^ 0x5c) & 0xff
  }
  return out
}

function firstContentPart(files: Record<string, Uint8Array>): string {
  const names = Object.keys(files)
  const pick = names.find((n) => n.endsWith('.xml') && n !== '[Content_Types].xml' && !n.includes('_rels/'))
  return pick ?? names[0] ?? '[Content_Types].xml'
}

function firstRelsPart(input: Uint8Array): string {
  const files = unzipSync(input)
  const rels = Object.keys(files).find((n) => n.endsWith('.rels') && n !== '_rels/.rels')
  return rels ?? '_rels/.rels'
}
