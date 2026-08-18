import { describe, it, expect } from 'vitest'
import { recoverXml, checkWellFormed } from '../../src/core/xml/xml-recovery'

const enc = (s: string): Uint8Array => new TextEncoder().encode(s)

describe('XML recovery (Phase 1, dev prompt §3)', () => {
  it('passes a well-formed document through unchanged', () => {
    const res = recoverXml(enc('<a><b>x</b></a>'))
    expect(res.wellFormed).toBe(true)
    expect(res.recovered).toBe(false)
    expect(res.unclosedTags).toHaveLength(0)
  })

  it('closes tags left open at EOF and keeps the text', () => {
    const res = recoverXml(enc('<a><b>hello'))
    expect(res.wellFormed).toBe(false)
    expect(res.unclosedTags).toEqual(['a', 'b'])
    expect(res.xml).toContain('hello')
    // The salvaged XML must itself be well-formed.
    expect(checkWellFormed(res.xml).ok).toBe(true)
  })

  it('recovers from a truncated tag mid-stream', () => {
    const res = recoverXml(enc('<root><item>one</item><item>two</it'))
    expect(res.wellFormed).toBe(false)
    expect(checkWellFormed(res.xml).ok).toBe(true)
    expect(res.xml).toContain('one')
  })

  it('strips illegal XML control characters and reports the count', () => {
    const res = recoverXml(enc('<a>bad\x00\x01char</a>'))
    expect(res.strippedControlChars).toBe(2)
    expect(checkWellFormed(res.xml).ok).toBe(true)
    expect(res.xml).toContain('badchar')
  })

  it('records how far it parsed on a mid-stream error (spec §44)', () => {
    const res = recoverXml(enc('<a><b>ok</b><c></wrong></a>'))
    expect(res.error).toBeDefined()
    expect(res.parsedLength).toBeGreaterThan(0)
    expect(res.parsedLength).toBeLessThan(res.originalLength)
  })
})
