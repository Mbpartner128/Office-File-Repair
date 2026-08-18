import { useTranslation } from 'react-i18next'
import { useAppStore, type FileEntry } from '../store/useAppStore'
import { statusStyle } from '../ui/status'

function StatusLabel({ entry }: { entry: FileEntry }): React.JSX.Element {
  const { t } = useTranslation()
  if (entry.status === 'diagnosing') return <span className="text-gray-400">{t('status.diagnosing')}…</span>
  if (entry.status === 'error') return <span className="text-red-600">{t('status.error')}</span>
  const overall = entry.response?.diagnosis.overall
  if (!overall) return <span className="text-gray-400">—</span>
  const s = statusStyle(overall)
  return (
    <span>
      {s.dot} {t(s.i18nKey)}
    </span>
  )
}

export function FileList(): React.JSX.Element {
  const { t } = useTranslation()
  const files = useAppStore((s) => s.files)
  const selectedId = useAppStore((s) => s.selectedId)
  const selectFile = useAppStore((s) => s.selectFile)
  const removeFile = useAppStore((s) => s.removeFile)

  if (files.length === 0) {
    return <div className="p-4 text-sm text-gray-400">{t('list.empty')}</div>
  }

  return (
    <ul className="divide-y divide-gray-100">
      {files.map((entry) => (
        <li
          key={entry.id}
          onClick={() => selectFile(entry.id)}
          className={`cursor-pointer px-3 py-2 hover:bg-gray-50 ${
            selectedId === entry.id ? 'bg-gray-100' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-sm font-medium text-gray-800" title={entry.name}>
              {entry.name}
            </span>
            <button
              onClick={(e) => {
                e.stopPropagation()
                removeFile(entry.id)
              }}
              className="shrink-0 text-xs text-gray-400 hover:text-red-600"
              title={t('common.remove')}
            >
              ✕
            </button>
          </div>
          <div className="mt-0.5 text-xs">
            <StatusLabel entry={entry} />
          </div>
        </li>
      ))}
    </ul>
  )
}
