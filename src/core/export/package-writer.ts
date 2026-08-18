import { zipSync } from 'fflate'

/**
 * Write a set of parts into a new, well-formed ZIP/OPC package. This is the
 * final "pack it back up" step (dev prompt §1 step 4). Part bytes are carried
 * verbatim; we do not interpret them here.
 */
export function writePackage(parts: ReadonlyMap<string, Uint8Array>): Uint8Array {
  const files: Record<string, Uint8Array> = {}
  for (const [name, bytes] of parts) {
    // fflate wants ArrayBuffer-backed arrays.
    files[name] = bytes instanceof Uint8Array && bytes.buffer instanceof ArrayBuffer
      ? bytes
      : new Uint8Array(bytes)
  }
  return zipSync(files, { level: 6 })
}
