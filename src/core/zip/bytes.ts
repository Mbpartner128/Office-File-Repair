/**
 * Little-endian byte readers and buffer helpers used by the ZIP reader.
 * All readers are bounds-safe: out-of-range indexes read as 0 rather than
 * throwing, so a truncated header degrades to recoverable data instead of a
 * crash (this is a repair tool — see dev prompt §2/§3).
 */

export function u16(b: Uint8Array, o: number): number {
  return (b[o] ?? 0) | ((b[o + 1] ?? 0) << 8)
}

export function u32(b: Uint8Array, o: number): number {
  return ((b[o] ?? 0) | ((b[o + 1] ?? 0) << 8) | ((b[o + 2] ?? 0) << 16) | ((b[o + 3] ?? 0) << 24)) >>> 0
}

/**
 * Read an 8-byte little-endian value as a JS number. ZIP64 in this product only
 * needs to distinguish "fits in a real file" sizes; anything beyond 2^53 is not
 * a realistic Office file, so precision loss there is acceptable.
 */
export function u64(b: Uint8Array, o: number): number {
  const lo = u32(b, o)
  const hi = u32(b, o + 4)
  return hi * 0x1_0000_0000 + lo
}

export function concatBytes(chunks: readonly Uint8Array[]): Uint8Array {
  let total = 0
  for (const c of chunks) total += c.length
  const out = new Uint8Array(total)
  let off = 0
  for (const c of chunks) {
    out.set(c, off)
    off += c.length
  }
  return out
}
