import iconv from 'iconv-lite'
import { crc32 } from '../../src/core/zip/crc32'
import { concatBytes } from '../../src/core/zip/bytes'

/**
 * Minimal STORED-only ZIP builder for tests. Unlike a real zip library it gives
 * full control over the entry-name encoding and General Purpose Bit Flag, so we
 * can construct archives with CP932 (Shift-JIS) names and bit 11 cleared — the
 * exact case the reader must handle for Japanese Windows archives.
 */
export interface RawEntryInput {
  name: string
  data: Uint8Array | string
  /** true → UTF-8 name with GPF bit 11 set; false → CP932 name, bit 11 clear. */
  utf8?: boolean
}

function w16(n: number): Uint8Array {
  return new Uint8Array([n & 0xff, (n >>> 8) & 0xff])
}

function w32(n: number): Uint8Array {
  return new Uint8Array([n & 0xff, (n >>> 8) & 0xff, (n >>> 16) & 0xff, (n >>> 24) & 0xff])
}

function toBytes(data: Uint8Array | string): Uint8Array {
  return typeof data === 'string' ? new TextEncoder().encode(data) : data
}

function encodeName(name: string, utf8: boolean): Uint8Array {
  return utf8 ? new TextEncoder().encode(name) : new Uint8Array(iconv.encode(name, 'cp932'))
}

export function buildStoredZip(entries: RawEntryInput[]): Uint8Array {
  const locals: Uint8Array[] = []
  const centrals: Uint8Array[] = []
  let offset = 0

  for (const e of entries) {
    const utf8 = e.utf8 ?? false
    const data = toBytes(e.data)
    const nameBytes = encodeName(e.name, utf8)
    const gp = utf8 ? 0x0800 : 0x0000
    const crc = crc32(data)

    const localHeader = concatBytes([
      w32(0x04034b50), // local file header signature
      w16(20), // version needed
      w16(gp), // general purpose flag
      w16(0), // method: stored
      w16(0), // mod time
      w16(0), // mod date
      w32(crc),
      w32(data.length), // compressed size
      w32(data.length), // uncompressed size
      w16(nameBytes.length),
      w16(0), // extra len
      nameBytes,
    ])
    locals.push(localHeader, data)
    const localOffset = offset
    offset += localHeader.length + data.length

    centrals.push(
      concatBytes([
        w32(0x02014b50), // central file header signature
        w16(20), // version made by
        w16(20), // version needed
        w16(gp),
        w16(0), // method: stored
        w16(0), // mod time
        w16(0), // mod date
        w32(crc),
        w32(data.length),
        w32(data.length),
        w16(nameBytes.length),
        w16(0), // extra len
        w16(0), // comment len
        w16(0), // disk number start
        w16(0), // internal attrs
        w32(0), // external attrs
        w32(localOffset),
        nameBytes,
      ]),
    )
  }

  const localBytes = concatBytes(locals)
  const centralBytes = concatBytes(centrals)
  const eocd = concatBytes([
    w32(0x06054b50), // EOCD signature
    w16(0), // disk number
    w16(0), // disk with CD
    w16(entries.length),
    w16(entries.length),
    w32(centralBytes.length),
    w32(localBytes.length), // CD offset
    w16(0), // comment len
  ])

  return concatBytes([localBytes, centralBytes, eocd])
}

/** Overwrite the End Of Central Directory signature so Stage 1 discovery fails. */
export function smashEocd(zip: Uint8Array): Uint8Array {
  const copy = zip.slice()
  for (let i = copy.length - 22; i >= 0; i--) {
    if (copy[i] === 0x50 && copy[i + 1] === 0x4b && copy[i + 2] === 0x05 && copy[i + 3] === 0x06) {
      copy[i] = 0x00 // corrupt the 'P'
      break
    }
  }
  return copy
}
