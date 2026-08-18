/**
 * Output file naming (spec §22, §42): `名前_repaired.拡張子`. The original is
 * never touched — this only computes the new name.
 */
export function repairedFileName(name: string): string {
  const slash = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'))
  const base = name.slice(slash + 1)
  const dir = name.slice(0, slash + 1)
  const dot = base.lastIndexOf('.')
  if (dot <= 0) return dir + base + '_repaired'
  return dir + base.slice(0, dot) + '_repaired' + base.slice(dot)
}
