/**
 * Standard (IEEE) CRC-32, pure JS. Used to verify that a decompressed ZIP entry
 * matches the CRC recorded in its header, so diagnosis can tell "data intact"
 * from "data corrupted". fflate does not expose a standalone CRC, hence this.
 */

const TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xed_b8_83_20 ^ (c >>> 1) : c >>> 1
    }
    t[n] = c >>> 0
  }
  return t
})()

export function crc32(data: Uint8Array): number {
  let c = 0xff_ff_ff_ff
  for (const b of data) {
    c = (TABLE[(c ^ b) & 0xff] as number) ^ (c >>> 8)
  }
  return (c ^ 0xff_ff_ff_ff) >>> 0
}
