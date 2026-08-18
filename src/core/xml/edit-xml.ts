/**
 * Surgical XML edits for repair. We deliberately do NOT re-serialize documents
 * through a high-level library (dev prompt §1) — that would silently drop
 * features the library doesn't understand. Instead we remove only specific,
 * self-closing empty elements (an OOXML `<sheet .../>` or `<Relationship .../>`)
 * identified by an attribute value, leaving every other byte of the part
 * untouched. OOXML attribute values never contain an unescaped '>', so a bounded
 * match on a single element tag is safe for these machine-generated parts.
 */

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Remove self-closing elements whose local name is `localName` and whose
 * `attrName` attribute value is in `values`. Returns the edited XML and how many
 * elements were removed.
 */
export function removeSelfClosingElements(
  xml: string,
  localName: string,
  attrName: string,
  values: ReadonlySet<string>,
): { xml: string; removed: number } {
  if (values.size === 0) return { xml, removed: 0 }
  const ln = escapeRegExp(localName)
  const an = escapeRegExp(attrName)
  // <[prefix:]localName ...attrs... />
  const elementRe = new RegExp(`<(?:[A-Za-z_][\\w.-]*:)?${ln}\\b[^>]*?/>`, 'g')
  const attrReDouble = new RegExp(`\\b${an}\\s*=\\s*"([^"]*)"`)
  const attrReSingle = new RegExp(`\\b${an}\\s*=\\s*'([^']*)'`)

  let removed = 0
  const out = xml.replace(elementRe, (match) => {
    const m = attrReDouble.exec(match) ?? attrReSingle.exec(match)
    if (m && m[1] !== undefined && values.has(m[1])) {
      removed++
      return ''
    }
    return match
  })
  return { xml: out, removed }
}
