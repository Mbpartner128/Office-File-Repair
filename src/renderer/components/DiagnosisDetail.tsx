import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { FileEntry } from '../store/useAppStore'
import { statusStyle, healthStyle, formatBytes } from '../ui/status'
import { PreviewPanel } from './PreviewPanel'

export function DiagnosisDetail({ entry }: { entry: FileEntry }): React.JSX.Element {
  const { t } = useTranslation()
  const [showParts, setShowParts] = useState(false)

  if (entry.status === 'diagnosing') {
    return <div className="p-6 text-sm text-gray-500">{t('detail.diagnosingNote')}</div>
  }
  if (entry.status === 'error' || !entry.response) {
    return (
      <div className="p-6 text-sm text-red-600">
        {t('status.error')}: {entry.error ?? 'unknown'}
      </div>
    )
  }

  const { diagnosis, fileInfo, preview } = entry.response
  const s = statusStyle(diagnosis.overall)

  return (
    <div className="space-y-5 p-5">
      {/* Header: file + overall status */}
      <div>
        <h2 className="text-lg font-semibold text-gray-900">{fileInfo.name}</h2>
        <p className="text-xs text-gray-400">{formatBytes(fileInfo.size)}</p>
        <div className={`mt-3 inline-block rounded-md border px-3 py-1.5 text-sm ${s.className}`}>
          {s.dot} {t(s.i18nKey)}
        </div>
      </div>

      {/* Preview */}
      <section>
        <h3 className="mb-2 text-sm font-semibold text-gray-700">{t('preview.title')}</h3>
        <PreviewPanel preview={preview} />
      </section>

      {/* Free gate — no save in the free version (§31) */}
      <section className="rounded-md border border-gray-200 bg-gray-50 p-4">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium text-gray-800">{t('gate.title')}</span>
          <button
            disabled
            className="cursor-not-allowed rounded bg-gray-300 px-3 py-1.5 text-sm text-gray-600"
            title={t('gate.message')}
          >
            🔒 {t('gate.title')}
          </button>
        </div>
        <p className="mt-2 text-xs text-gray-500">{t('gate.message')}</p>
        <p className="text-xs text-gray-400">{t('gate.freeNote')}</p>
      </section>

      {/* Warnings */}
      {diagnosis.warnings.length > 0 && (
        <section>
          <h3 className="mb-1 text-sm font-semibold text-gray-700">{t('detail.warnings')}</h3>
          <ul className="list-inside list-disc text-xs text-amber-700">
            {diagnosis.warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </section>
      )}

      {/* Detailed part diagnosis (§45) */}
      <section>
        <button
          onClick={() => setShowParts((v) => !v)}
          className="text-sm text-blue-700 hover:underline"
        >
          {showParts ? t('detail.hideDetails') : t('detail.showDetails')}
        </button>
        {showParts && (
          <table className="mt-2 w-full text-left text-xs">
            <thead className="text-gray-400">
              <tr>
                <th className="py-1 pr-2">{t('detail.part')}</th>
                <th className="py-1 pr-2">{t('detail.category')}</th>
                <th className="py-1">{t('list.status')}</th>
              </tr>
            </thead>
            <tbody>
              {diagnosis.parts.map((p, i) => {
                const h = healthStyle(p.health)
                return (
                  <tr key={i} className="border-t border-gray-100">
                    <td className="py-1 pr-2 font-mono text-gray-700">{p.partName}</td>
                    <td className="py-1 pr-2 text-gray-500">{p.category}</td>
                    <td className={`py-1 ${h.className}`}>
                      {h.mark} {t(h.i18nKey)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}
