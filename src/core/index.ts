import { FileSource } from './zip/random-access'
import { ResilientZipReader } from './zip/resilient-zip-reader'

export { FileSource, BufferSource } from './zip/random-access'
export type { RandomAccessSource } from './zip/random-access'
export { ResilientZipReader } from './zip/resilient-zip-reader'
export type {
  ZipEntry,
  ZipContainerDiagnosis,
  ZipReadStrategy,
  EntryReadResult,
} from './zip/resilient-zip-reader'
export { crc32 } from './zip/crc32'
export {
  decodeEntryName,
  normalizeEntryName,
  GPF_UTF8,
  GPF_DATA_DESCRIPTOR,
} from './zip/entry-name'

export { recoverXml, checkWellFormed, decodeXmlText } from './xml/xml-recovery'
export type { XmlRecoveryResult, XmlWellFormedResult } from './xml/xml-recovery'

export { parseContentTypes, resolveContentType } from './opc/content-types'
export type { ContentTypes } from './opc/content-types'
export { parseRelationships, resolveTarget } from './opc/relationships'
export type { Relationship } from './opc/relationships'
export { buildOpcModel, CONTENT_TYPES_PART, ROOT_RELS_PART } from './opc/opc-package'
export type { OpcPackageModel, OpcPart } from './opc/opc-package'

/**
 * Open an Office/OPC container from a file path. Opens READ-ONLY and returns a
 * fault-tolerant reader; the caller owns closing it. Convenience wrapper used by
 * the worker.
 */
export async function openContainer(path: string): Promise<ResilientZipReader> {
  const src = await FileSource.open(path)
  return ResilientZipReader.open(src)
}
