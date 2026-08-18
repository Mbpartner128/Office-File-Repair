import { SaxesParser, type SaxesTag } from 'saxes'
import { decodeXmlText } from '../xml/xml-recovery'

/**
 * A single OPC relationship from a `.rels` part. Relationships connect parts
 * (e.g. a workbook to its worksheets). When we drop an unrecoverable part in a
 * later phase, we must also drop the relationships that point at it (dev prompt
 * §1 step 2), so parsing them tolerantly matters.
 */
export interface Relationship {
  id: string
  type: string
  target: string
  targetMode: 'Internal' | 'External'
}

function getAttr(attrs: Record<string, string>, name: string): string | undefined {
  if (name in attrs) return attrs[name]
  const lower = name.toLowerCase()
  for (const key of Object.keys(attrs)) {
    if (key.toLowerCase() === lower) return attrs[key]
  }
  return undefined
}

export function parseRelationships(bytes: Uint8Array): Relationship[] {
  const text = decodeXmlText(bytes)
  const rels: Relationship[] = []

  const parser = new SaxesParser({ fragment: true })
  parser.on('opentag', (tag: SaxesTag) => {
    // Parser runs without the xmlns option, so attributes are plain strings.
    const attrs = tag.attributes as Record<string, string>
    const local = (tag.name.split(':').pop() ?? tag.name).toLowerCase()
    if (local !== 'relationship') return
    const id = getAttr(attrs, 'Id')
    const type = getAttr(attrs, 'Type')
    const target = getAttr(attrs, 'Target')
    if (!id || !type || target === undefined) return
    const mode = getAttr(attrs, 'TargetMode')
    rels.push({
      id,
      type,
      target,
      targetMode: mode === 'External' ? 'External' : 'Internal',
    })
  })
  parser.on('error', () => {
    /* tolerant: keep whatever parsed */
  })
  try {
    parser.write(text)
    parser.close()
  } catch {
    /* ignore — partial list still useful */
  }

  return rels
}

/**
 * Resolve a relationship Target (which is relative to the *source part's*
 * directory) into an absolute, leading-'/' part name. Entry names in the ZIP
 * are always '/'-separated (dev prompt §9), so this is pure string math on
 * posix-style paths — never OS path joins.
 */
export function resolveTarget(sourcePartName: string, target: string): string {
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(target)) return target // external URI, leave as-is
  if (target.startsWith('/')) return normalizePosix(target)
  const sourceDir = sourcePartName.slice(0, sourcePartName.lastIndexOf('/') + 1)
  return normalizePosix(sourceDir + target)
}

/** Collapse '.' and '..' segments in a '/'-separated path. */
function normalizePosix(path: string): string {
  const leading = path.startsWith('/')
  const out: string[] = []
  for (const seg of path.split('/')) {
    if (seg === '' || seg === '.') continue
    if (seg === '..') out.pop()
    else out.push(seg)
  }
  return (leading ? '/' : '') + out.join('/')
}
