import type { OverallStatus, PartDiagnosis } from '../store/useAppStore'

export interface StatusStyle {
  i18nKey: string
  dot: string // colored indicator
  className: string // tailwind classes for a pill
}

/** Map an overall status to a localized label key and colors (spec §27). */
export function statusStyle(status: OverallStatus): StatusStyle {
  switch (status) {
    case 'healthy':
      return { i18nKey: 'status.healthy', dot: '🟢', className: 'bg-green-50 text-green-800 border-green-200' }
    case 'fully-repairable':
      return { i18nKey: 'status.fullyRepairable', dot: '🟢', className: 'bg-green-50 text-green-800 border-green-200' }
    case 'repairable':
      return { i18nKey: 'status.repairable', dot: '🟢', className: 'bg-green-50 text-green-800 border-green-200' }
    case 'partially-recoverable':
      return { i18nKey: 'status.partiallyRecoverable', dot: '🟠', className: 'bg-amber-50 text-amber-800 border-amber-200' }
    case 'unrepairable':
      return { i18nKey: 'status.unrepairable', dot: '🔴', className: 'bg-red-50 text-red-800 border-red-200' }
  }
}

export interface HealthStyle {
  i18nKey: string
  mark: string
  className: string
}

/** Map a part health to a mark and color (spec §14/§45). */
export function healthStyle(health: PartDiagnosis['health']): HealthStyle {
  switch (health) {
    case 'ok':
      return { i18nKey: 'health.ok', mark: '✓', className: 'text-green-700' }
    case 'partial':
      return { i18nKey: 'health.partial', mark: '△', className: 'text-amber-700' }
    case 'damaged':
      return { i18nKey: 'health.damaged', mark: '✕', className: 'text-red-700' }
    case 'missing':
      return { i18nKey: 'health.missing', mark: '✕', className: 'text-red-700' }
  }
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
