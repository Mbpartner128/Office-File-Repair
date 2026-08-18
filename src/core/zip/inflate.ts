import { inflateSync, Inflate } from 'fflate'
import { concatBytes } from './bytes'

/**
 * Inflate a raw DEFLATE stream (ZIP method 8). Tolerant by design: if the
 * stream is truncated or trailing bytes follow (e.g. a data descriptor, or the
 * boundary we guessed during local-header scanning), we keep whatever fully
 * inflated blocks produced rather than throwing away the whole part. This is the
 * "recover what you can" contract (dev prompt §3/§7).
 */
export interface InflateResult {
  data: Uint8Array
  complete: boolean
  error?: string
}

export function rawInflate(input: Uint8Array): InflateResult {
  // Fast path: a clean, complete stream.
  try {
    return { data: inflateSync(input), complete: true }
  } catch {
    /* fall through to streaming, partial recovery */
  }

  const chunks: Uint8Array[] = []
  let error: string | undefined
  const inf = new Inflate((chunk) => {
    if (chunk.length) chunks.push(chunk)
  })
  try {
    inf.push(input, true)
  } catch (err) {
    error = (err as Error).message
  }
  const result: InflateResult = { data: concatBytes(chunks), complete: false }
  if (error) result.error = error
  return result
}
