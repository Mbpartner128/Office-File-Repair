import type { ResilientZipReader, ZipEntry } from '../zip/resilient-zip-reader'
import { parseContentTypes, resolveContentType, type ContentTypes } from './content-types'
import { parseRelationships, type Relationship } from './relationships'

/** Well-known part name for the content-types stream (has no extension rule). */
export const CONTENT_TYPES_PART = '[Content_Types].xml'
/** Package-level relationships part. */
export const ROOT_RELS_PART = '_rels/.rels'

export interface OpcPart {
  /** Absolute part name with a leading '/', e.g. '/xl/workbook.xml'. */
  partName: string
  /** ZIP entry name (no leading '/'), e.g. 'xl/workbook.xml'. */
  entryName: string
  contentType: string | null
  uncompressedSize: number
  entry: ZipEntry
}

export interface OpcPackageModel {
  /** True when [Content_Types].xml was present and parsed. */
  hasContentTypes: boolean
  contentTypes: ContentTypes | null
  /** Package-level relationships (from /_rels/.rels). */
  rootRelationships: Relationship[]
  /** All non-directory parts (excludes [Content_Types].xml and *.rels? no — includes them). */
  parts: OpcPart[]
  warnings: string[]
}

/**
 * Build a logical OPC package view over a (possibly damaged) ZIP. Reads only the
 * two structural parts it needs to interpret up front ([Content_Types].xml and
 * /_rels/.rels); every other part is listed with its resolved content type but
 * its bytes are read lazily/on demand later. Nothing is written.
 */
export async function buildOpcModel(reader: ResilientZipReader): Promise<OpcPackageModel> {
  const warnings: string[] = []

  // Content types.
  let contentTypes: ContentTypes | null = null
  const ctEntry = reader.getEntry(CONTENT_TYPES_PART)
  if (ctEntry) {
    const read = await reader.readEntry(ctEntry)
    if (read.data.length > 0) {
      contentTypes = parseContentTypes(read.data)
      if (!read.ok) warnings.push('[Content_Types].xml was damaged; parsed partially')
    } else {
      warnings.push('[Content_Types].xml present but unreadable')
    }
  } else {
    warnings.push('[Content_Types].xml is missing')
  }

  // Root relationships.
  let rootRelationships: Relationship[] = []
  const relsEntry = reader.getEntry(ROOT_RELS_PART)
  if (relsEntry) {
    const read = await reader.readEntry(relsEntry)
    if (read.data.length > 0) {
      rootRelationships = parseRelationships(read.data)
      if (!read.ok) warnings.push('/_rels/.rels was damaged; parsed partially')
    }
  } else {
    warnings.push('/_rels/.rels is missing')
  }

  // Map every entry to a logical part.
  const parts: OpcPart[] = []
  for (const entry of reader.entries) {
    if (entry.isDirectory) continue
    const partName = '/' + entry.normalizedName
    const contentType = contentTypes ? resolveContentType(contentTypes, partName) : null
    parts.push({
      partName,
      entryName: entry.normalizedName,
      contentType,
      uncompressedSize: entry.uncompressedSize,
      entry,
    })
  }

  return {
    hasContentTypes: contentTypes !== null,
    contentTypes,
    rootRelationships,
    parts,
    warnings,
  }
}
