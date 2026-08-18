import type { RandomAccessSource } from './random-access'
import { concatBytes, u16, u32, u64 } from './bytes'
import { crc32 } from './crc32'
import { rawInflate } from './inflate'
import {
  decodeEntryName,
  normalizeEntryName,
  type EntryNameEncoding,
  GPF_DATA_DESCRIPTOR,
} from './entry-name'

// Signatures as little-endian uint32 (the byte order they appear on disk).
const SIG_LOCAL = 0x0403_4b50 // "PK\x03\x04"
const SIG_CENTRAL = 0x0201_4b50 // "PK\x01\x02"
const SIG_EOCD = 0x0605_4b50 // "PK\x05\x06"
const SIG_ZIP64_EOCD = 0x0606_4b50 // "PK\x06\x06"
const SIG_ZIP64_LOCATOR = 0x0706_4b50 // "PK\x06\x07"

const METHOD_STORED = 0
const METHOD_DEFLATE = 8

/** The signature bytes, LE, for scanning. */
function sigBytes(sig: number): Uint8Array {
  return new Uint8Array([sig & 0xff, (sig >>> 8) & 0xff, (sig >>> 16) & 0xff, (sig >>> 24) & 0xff])
}

export type ZipReadStrategy = 'central-directory' | 'local-header-scan'

export interface ZipEntry {
  /** Raw name bytes as stored (before decoding). */
  nameRaw: Uint8Array
  /** Decoded name. */
  name: string
  /** '/'-separated, NFC-normalized name for lookup. */
  normalizedName: string
  nameEncoding: EntryNameEncoding
  method: number
  gpFlag: number
  crc32: number
  /** -1 when unknown (streamed entry found during local scan). */
  compressedSize: number
  /** -1 when unknown. */
  uncompressedSize: number
  localHeaderOffset: number
  hasDataDescriptor: boolean
  isDirectory: boolean
  source: ZipReadStrategy
}

export interface ZipContainerDiagnosis {
  strategy: ZipReadStrategy
  eocdFound: boolean
  centralDirectoryOk: boolean
  zip64: boolean
  declaredEntryCount: number | null
  recoveredEntryCount: number
  truncated: boolean
  warnings: string[]
}

export interface EntryReadResult {
  data: Uint8Array
  method: number
  /** Fully decompressed to the expected size with matching CRC (when known). */
  ok: boolean
  /** null when the CRC or uncompressed size was unknown. */
  crcOk: boolean | null
  /** Bytes actually recovered. */
  recoveredBytes: number
  /** Expected uncompressed size, or -1 when unknown. */
  expectedBytes: number
  notes: string[]
}

const CHUNK = 1 << 16
const MAX_NAME_LEN = 1 << 16

/**
 * Fault-tolerant ZIP reader. Two-stage (dev prompt §2):
 *   1. Read via the Central Directory (fast, normal path).
 *   2. If that fails or yields nothing, scan the whole file for Local File
 *      Header signatures and recover each entry individually.
 * It never loads the whole file into memory and never throws on a structurally
 * broken archive — it returns whatever entries it could recover plus a
 * diagnosis describing what was wrong.
 */
export class ResilientZipReader {
  private constructor(
    private readonly src: RandomAccessSource,
    private readonly fileSize: number,
    readonly entries: ZipEntry[],
    readonly diagnosis: ZipContainerDiagnosis,
  ) {}

  static async open(src: RandomAccessSource): Promise<ResilientZipReader> {
    const fileSize = await src.size()
    const warnings: string[] = []

    // Stage 1 — Central Directory.
    try {
      const viaCentral = await readViaCentralDirectory(src, fileSize, warnings)
      if (viaCentral && viaCentral.entries.length > 0) {
        return new ResilientZipReader(src, fileSize, viaCentral.entries, viaCentral.diagnosis)
      }
      if (viaCentral) warnings.push('central directory produced no entries; falling back to local scan')
    } catch (err) {
      warnings.push(`central directory read failed: ${(err as Error).message}`)
    }

    // Stage 2 — Local File Header scan.
    const viaScan = await readViaLocalScan(src, fileSize, warnings)
    return new ResilientZipReader(src, fileSize, viaScan.entries, viaScan.diagnosis)
  }

  listNames(): string[] {
    return this.entries.filter((e) => !e.isDirectory).map((e) => e.normalizedName)
  }

  getEntry(name: string): ZipEntry | undefined {
    const target = normalizeEntryName(name.replace(/^\//, ''))
    return this.entries.find((e) => e.normalizedName === target)
  }

  hasEntry(name: string): boolean {
    return this.getEntry(name) !== undefined
  }

  /**
   * Read and decompress one entry. Never throws — on trouble it returns the
   * partial bytes it recovered with ok:false and explanatory notes.
   */
  async readEntry(entry: ZipEntry): Promise<EntryReadResult> {
    const notes: string[] = []
    const dataOffset = await this.resolveDataOffset(entry, notes)
    if (dataOffset === null) {
      return {
        data: new Uint8Array(0),
        method: entry.method,
        ok: false,
        crcOk: null,
        recoveredBytes: 0,
        expectedBytes: entry.uncompressedSize,
        notes,
      }
    }

    // Determine how many compressed bytes to read.
    let compLength = entry.compressedSize
    if (compLength < 0) {
      const bound = this.nextBoundary(entry)
      compLength = Math.max(0, bound - dataOffset)
      notes.push(`compressed size unknown; bounded to next header (${compLength} bytes)`)
    }
    const compressed = await this.readFully(dataOffset, compLength)

    let data: Uint8Array
    let complete = true
    if (entry.method === METHOD_STORED) {
      data = entry.uncompressedSize >= 0 ? compressed.subarray(0, entry.uncompressedSize) : compressed
    } else if (entry.method === METHOD_DEFLATE) {
      const inflated = rawInflate(compressed)
      data = inflated.data
      complete = inflated.complete
      if (inflated.error) notes.push(`inflate: ${inflated.error}`)
    } else {
      notes.push(`unsupported compression method ${entry.method}`)
      return {
        data: new Uint8Array(0),
        method: entry.method,
        ok: false,
        crcOk: null,
        recoveredBytes: 0,
        expectedBytes: entry.uncompressedSize,
        notes,
      }
    }

    let crcOk: boolean | null = null
    if (entry.uncompressedSize >= 0 && entry.crc32 !== 0) {
      crcOk = crc32(data) === entry.crc32 && data.length === entry.uncompressedSize
      if (!crcOk) notes.push('CRC/size mismatch — data is damaged or partial')
    }
    const sizeOk = entry.uncompressedSize < 0 || data.length === entry.uncompressedSize
    const ok = complete && sizeOk && crcOk !== false

    return {
      data,
      method: entry.method,
      ok,
      crcOk,
      recoveredBytes: data.length,
      expectedBytes: entry.uncompressedSize,
      notes,
    }
  }

  async close(): Promise<void> {
    await this.src.close()
  }

  // --- internals ---------------------------------------------------------

  /** Resolve the byte offset where an entry's data begins. */
  private async resolveDataOffset(entry: ZipEntry, notes: string[]): Promise<number | null> {
    const header = await this.readFully(entry.localHeaderOffset, 30)
    if (header.length < 30 || u32(header, 0) !== SIG_LOCAL) {
      notes.push('local file header missing or corrupt at recorded offset')
      // For local-scan entries the offset already points at the header, so this
      // means genuine corruption; nothing more we can do.
      return null
    }
    const nameLen = u16(header, 26)
    const extraLen = u16(header, 28)
    return entry.localHeaderOffset + 30 + nameLen + extraLen
  }

  /** Upper bound for an entry whose compressed size is unknown. */
  private nextBoundary(entry: ZipEntry): number {
    let bound = this.fileSize
    for (const other of this.entries) {
      if (other.localHeaderOffset > entry.localHeaderOffset && other.localHeaderOffset < bound) {
        bound = other.localHeaderOffset
      }
    }
    return bound
  }

  private async readFully(offset: number, length: number): Promise<Uint8Array> {
    if (length <= 0) return new Uint8Array(0)
    const parts: Uint8Array[] = []
    let read = 0
    while (read < length) {
      const chunk = await this.src.read(offset + read, Math.min(CHUNK, length - read))
      if (chunk.length === 0) break
      parts.push(chunk)
      read += chunk.length
    }
    return concatBytes(parts)
  }
}

// --- stage 1: central directory ------------------------------------------

interface StageResult {
  entries: ZipEntry[]
  diagnosis: ZipContainerDiagnosis
}

async function readViaCentralDirectory(
  src: RandomAccessSource,
  fileSize: number,
  warnings: string[],
): Promise<StageResult | null> {
  const eocd = await findEocd(src, fileSize)
  if (!eocd) return null

  let cdOffset = eocd.cdOffset
  let cdSize = eocd.cdSize
  let declaredCount = eocd.entryCount
  let zip64 = false

  // ZIP64 detection: sentinel values point us at the ZIP64 EOCD record.
  if (cdOffset === 0xff_ff_ff_ff || cdSize === 0xff_ff_ff_ff || declaredCount === 0xff_ff) {
    const z64 = await findZip64Eocd(src, eocd.eocdOffset)
    if (z64) {
      cdOffset = z64.cdOffset
      cdSize = z64.cdSize
      declaredCount = z64.entryCount
      zip64 = true
    } else {
      warnings.push('ZIP64 sentinels present but ZIP64 EOCD not found')
    }
  }

  if (cdOffset > fileSize) {
    warnings.push('central directory offset points past end of file (truncated)')
    return null
  }
  const cdBytesLen = Math.min(cdSize, fileSize - cdOffset)
  const cd = await readRegion(src, cdOffset, cdBytesLen)

  const entries: ZipEntry[] = []
  let pos = 0
  let truncated = false
  while (pos + 46 <= cd.length) {
    if (u32(cd, pos) !== SIG_CENTRAL) {
      truncated = true
      warnings.push(`central header signature mismatch at +${pos}; stopping`)
      break
    }
    const gpFlag = u16(cd, pos + 8)
    const method = u16(cd, pos + 10)
    const crc = u32(cd, pos + 16)
    let compSize = u32(cd, pos + 20)
    let uncompSize = u32(cd, pos + 24)
    const nameLen = u16(cd, pos + 28)
    const extraLen = u16(cd, pos + 30)
    const commentLen = u16(cd, pos + 32)
    let localOffset = u32(cd, pos + 42)
    const nameRaw = cd.subarray(pos + 46, pos + 46 + nameLen)
    const extra = cd.subarray(pos + 46 + nameLen, pos + 46 + nameLen + extraLen)

    if (compSize === 0xff_ff_ff_ff || uncompSize === 0xff_ff_ff_ff || localOffset === 0xff_ff_ff_ff) {
      const z = readZip64Extra(extra, { uncompSize, compSize, localOffset })
      uncompSize = z.uncompSize
      compSize = z.compSize
      localOffset = z.localOffset
      zip64 = true
    }

    entries.push(makeEntry({
      nameRaw,
      gpFlag,
      method,
      crc,
      compSize,
      uncompSize,
      localOffset,
      source: 'central-directory',
    }))
    pos += 46 + nameLen + extraLen + commentLen
  }

  if (entries.length === 0) return null

  return {
    entries,
    diagnosis: {
      strategy: 'central-directory',
      eocdFound: true,
      centralDirectoryOk: !truncated && (declaredCount === null || entries.length === declaredCount),
      zip64,
      declaredEntryCount: declaredCount,
      recoveredEntryCount: entries.length,
      truncated,
      warnings,
    },
  }
}

interface EocdInfo {
  eocdOffset: number
  entryCount: number
  cdSize: number
  cdOffset: number
}

async function findEocd(src: RandomAccessSource, fileSize: number): Promise<EocdInfo | null> {
  // EOCD is at the end, before an optional comment of up to 65535 bytes.
  const maxTail = Math.min(fileSize, 22 + 0xff_ff)
  const tail = await readRegion(src, fileSize - maxTail, maxTail)
  const needle = sigBytes(SIG_EOCD)
  for (let i = tail.length - 22; i >= 0; i--) {
    if (
      tail[i] === needle[0] &&
      tail[i + 1] === needle[1] &&
      tail[i + 2] === needle[2] &&
      tail[i + 3] === needle[3]
    ) {
      const eocdOffset = fileSize - maxTail + i
      return {
        eocdOffset,
        entryCount: u16(tail, i + 10),
        cdSize: u32(tail, i + 12),
        cdOffset: u32(tail, i + 16),
      }
    }
  }
  return null
}

interface Zip64Info {
  cdOffset: number
  cdSize: number
  entryCount: number
}

async function findZip64Eocd(src: RandomAccessSource, eocdOffset: number): Promise<Zip64Info | null> {
  // ZIP64 EOCD locator sits 20 bytes before the regular EOCD.
  if (eocdOffset < 20) return null
  const locator = await readRegion(src, eocdOffset - 20, 20)
  if (u32(locator, 0) !== SIG_ZIP64_LOCATOR) return null
  const z64Offset = u64(locator, 8)
  const rec = await readRegion(src, z64Offset, 56)
  if (u32(rec, 0) !== SIG_ZIP64_EOCD) return null
  return {
    entryCount: u64(rec, 32),
    cdSize: u64(rec, 40),
    cdOffset: u64(rec, 48),
  }
}

function readZip64Extra(
  extra: Uint8Array,
  fallback: { uncompSize: number; compSize: number; localOffset: number },
): { uncompSize: number; compSize: number; localOffset: number } {
  let pos = 0
  while (pos + 4 <= extra.length) {
    const id = u16(extra, pos)
    const size = u16(extra, pos + 2)
    if (id === 0x0001) {
      const body = extra.subarray(pos + 4, pos + 4 + size)
      let bp = 0
      const result = { ...fallback }
      if (fallback.uncompSize === 0xff_ff_ff_ff && bp + 8 <= body.length) {
        result.uncompSize = u64(body, bp)
        bp += 8
      }
      if (fallback.compSize === 0xff_ff_ff_ff && bp + 8 <= body.length) {
        result.compSize = u64(body, bp)
        bp += 8
      }
      if (fallback.localOffset === 0xff_ff_ff_ff && bp + 8 <= body.length) {
        result.localOffset = u64(body, bp)
        bp += 8
      }
      return result
    }
    pos += 4 + size
  }
  return { ...fallback }
}

// --- stage 2: local header scan ------------------------------------------

async function readViaLocalScan(
  src: RandomAccessSource,
  fileSize: number,
  warnings: string[],
): Promise<StageResult> {
  const offsets = await scanForSignature(src, fileSize, SIG_LOCAL)
  const entries: ZipEntry[] = []
  for (const off of offsets) {
    const header = await readRegion(src, off, 30)
    if (header.length < 30 || u32(header, 0) !== SIG_LOCAL) continue
    const gpFlag = u16(header, 6)
    const method = u16(header, 8)
    const crc = u32(header, 14)
    const compSize = u32(header, 18)
    const uncompSize = u32(header, 22)
    const nameLen = u16(header, 26)
    const extraLen = u16(header, 28)

    // Plausibility filter: reject accidental signature hits inside data.
    if (nameLen === 0 || nameLen > MAX_NAME_LEN) continue
    if (method !== METHOD_STORED && method !== METHOD_DEFLATE) continue

    const nameRaw = await readRegion(src, off + 30, nameLen)
    if (nameRaw.length < nameLen) continue

    const streamed = (gpFlag & GPF_DATA_DESCRIPTOR) !== 0 && compSize === 0
    entries.push(makeEntry({
      nameRaw,
      gpFlag,
      method,
      crc,
      compSize: streamed ? -1 : compSize,
      uncompSize: streamed ? -1 : uncompSize,
      localOffset: off,
      source: 'local-header-scan',
    }))
    void extraLen
  }

  if (entries.length === 0) {
    warnings.push('no recoverable local file headers found')
  }

  return {
    entries,
    diagnosis: {
      strategy: 'local-header-scan',
      eocdFound: false,
      centralDirectoryOk: false,
      zip64: false,
      declaredEntryCount: null,
      recoveredEntryCount: entries.length,
      truncated: true,
      warnings,
    },
  }
}

/** Scan the whole file (chunked, never fully resident) for a 4-byte signature. */
async function scanForSignature(
  src: RandomAccessSource,
  fileSize: number,
  sig: number,
): Promise<number[]> {
  const needle = Buffer.from(sigBytes(sig))
  const found: number[] = []
  let pos = 0
  let carry = Buffer.alloc(0)
  while (pos < fileSize) {
    const chunk = await src.read(pos, CHUNK)
    if (chunk.length === 0) break
    const buf = Buffer.concat([carry, Buffer.from(chunk)])
    const base = pos - carry.length
    let idx = buf.indexOf(needle, 0)
    while (idx !== -1) {
      found.push(base + idx)
      idx = buf.indexOf(needle, idx + 1)
    }
    carry = buf.subarray(buf.length - 3) // keep tail so boundary-spanning sigs are caught
    pos += chunk.length
  }
  return found
}

// --- shared helpers ------------------------------------------------------

async function readRegion(src: RandomAccessSource, offset: number, length: number): Promise<Uint8Array> {
  if (length <= 0) return new Uint8Array(0)
  const parts: Uint8Array[] = []
  let read = 0
  while (read < length) {
    const chunk = await src.read(offset + read, Math.min(CHUNK, length - read))
    if (chunk.length === 0) break
    parts.push(chunk)
    read += chunk.length
  }
  return concatBytes(parts)
}

function makeEntry(input: {
  nameRaw: Uint8Array
  gpFlag: number
  method: number
  crc: number
  compSize: number
  uncompSize: number
  localOffset: number
  source: ZipReadStrategy
}): ZipEntry {
  const decoded = decodeEntryName(input.nameRaw, input.gpFlag)
  const normalizedName = normalizeEntryName(decoded.name)
  return {
    nameRaw: input.nameRaw,
    name: decoded.name,
    normalizedName,
    nameEncoding: decoded.encoding,
    method: input.method,
    gpFlag: input.gpFlag,
    crc32: input.crc,
    compressedSize: input.compSize,
    uncompressedSize: input.uncompSize,
    localHeaderOffset: input.localOffset,
    hasDataDescriptor: (input.gpFlag & GPF_DATA_DESCRIPTOR) !== 0,
    isDirectory: normalizedName.endsWith('/'),
    source: input.source,
  }
}
