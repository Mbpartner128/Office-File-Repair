import iconv from 'iconv-lite'

/** ZIP General Purpose Bit Flag, bit 11: entry name/comment are UTF-8. */
export const GPF_UTF8 = 0x0800
/** GPF bit 3: sizes/CRC are zero in the local header and follow in a data descriptor. */
export const GPF_DATA_DESCRIPTOR = 0x0008

export type EntryNameEncoding = 'utf-8' | 'cp932'

export interface DecodedEntryName {
  name: string
  encoding: EntryNameEncoding
}

/**
 * Decode a raw ZIP entry-name byte sequence.
 *
 * Per dev prompt §8: if GPF bit 11 is set the name is UTF-8; otherwise it is a
 * legacy code page. For this product's primary market that legacy page is
 * CP932 (Shift-JIS), so Japanese entry names from Windows-created archives
 * decode correctly instead of turning into mojibake. We do NOT assume UTF-8.
 */
export function decodeEntryName(raw: Uint8Array, gpFlag: number): DecodedEntryName {
  if ((gpFlag & GPF_UTF8) !== 0) {
    return { name: new TextDecoder('utf-8', { fatal: false }).decode(raw), encoding: 'utf-8' }
  }
  return { name: iconv.decode(Buffer.from(raw), 'cp932'), encoding: 'cp932' }
}

/**
 * Normalize a ZIP entry name for comparison/lookup. ZIP paths always use '/'
 * (dev prompt §9 — never use OS path separators on entry names). We also apply
 * Unicode NFC so a Japanese name with dakuten survives NFD/NFC differences
 * between macOS and Windows (dev prompt §8).
 */
export function normalizeEntryName(name: string): string {
  return name.replace(/\\/g, '/').normalize('NFC')
}
