import { useTranslation } from 'react-i18next'
import type { PreviewResult } from '../store/useAppStore'

export function PreviewPanel({ preview }: { preview: PreviewResult }): React.JSX.Element {
  const { t } = useTranslation()

  if (!preview) {
    return <p className="text-sm text-gray-400">{t('preview.none')}</p>
  }

  if (preview.kind === 'docx') {
    return (
      <div className="space-y-2">
        <div className="flex gap-4 text-xs text-gray-500">
          <span>
            {preview.pageEstimate} {t('preview.pages')}
          </span>
          <span>
            {preview.imageCount} {t('preview.images')}
          </span>
        </div>
        {preview.openingText ? (
          <div className="rounded border border-gray-200 p-3">
            <div className="text-xs text-gray-400">{t('preview.opening')}</div>
            <p className="mt-1 whitespace-pre-line text-sm text-gray-700">{preview.openingText}</p>
          </div>
        ) : (
          <p className="text-sm text-gray-400">{t('preview.none')}</p>
        )}
      </div>
    )
  }

  if (preview.kind === 'pptx') {
    return (
      <div className="space-y-2">
        <div className="text-xs text-gray-500">
          {preview.slideCount} {t('preview.slides')}
        </div>
        <ol className="space-y-1">
          {preview.titles.map((title, i) => (
            <li key={i} className="flex gap-2 text-sm text-gray-700">
              <span className="w-6 shrink-0 text-right text-xs text-gray-400">{i + 1}.</span>
              <span className="truncate">{title || '—'}</span>
            </li>
          ))}
        </ol>
      </div>
    )
  }

  if (preview.kind !== 'xlsx' || preview.sheets.length === 0) {
    return <p className="text-sm text-gray-400">{t('preview.none')}</p>
  }

  return (
    <div className="space-y-3">
      {preview.sheets.map((sheet, i) => (
        <div key={i} className="rounded border border-gray-200 p-3">
          <div className="flex items-baseline justify-between">
            <span className="text-sm font-medium text-gray-800">
              {t('preview.sheet')}: {sheet.name}
            </span>
            <span className="text-xs text-gray-500">
              {sheet.rows} {t('preview.rows')} · {sheet.cols} {t('preview.cols')}
            </span>
          </div>
          {sheet.sampleCells.length > 0 && (
            <div className="mt-2">
              <div className="text-xs text-gray-400">{t('preview.sample')}</div>
              <div className="mt-1 flex flex-wrap gap-1">
                {sheet.sampleCells.map((cell, j) => (
                  <span key={j} className="rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-700">
                    {cell}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
