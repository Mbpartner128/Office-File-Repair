import { describe, it, expect } from 'vitest'
import ja from '../src/renderer/locales/ja.json'
import en from '../src/renderer/locales/en.json'

type Json = Record<string, unknown>

function flattenKeys(obj: Json, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key
    return value && typeof value === 'object' && !Array.isArray(value)
      ? flattenKeys(value as Json, path)
      : [path]
  })
}

describe('i18n resources (Phase 0)', () => {
  it('ja and en expose identical key sets', () => {
    const jaKeys = flattenKeys(ja as Json).sort()
    const enKeys = flattenKeys(en as Json).sort()
    expect(jaKeys).toEqual(enKeys)
  })

  it('can resolve a Japanese string from ja.json', () => {
    expect((ja as Json)['app']).toBeTruthy()
    expect(JSON.stringify(ja)).toContain('ホーム')
  })
})
