import { useTranslation } from 'react-i18next'
import { useAppStore } from '../store/useAppStore'
import { FileList } from '../components/FileList'
import { DiagnosisDetail } from '../components/DiagnosisDetail'
import { Dropzone } from '../components/Dropzone'

/** Two-pane repair view (spec §55): file list on the left, details on the right. */
export function RepairScreen(): React.JSX.Element {
  const { t } = useTranslation()
  const files = useAppStore((s) => s.files)
  const selectedId = useAppStore((s) => s.selectedId)
  const clearFiles = useAppStore((s) => s.clearFiles)
  const selected = files.find((f) => f.id === selectedId) ?? null

  return (
    <div className="flex h-full">
      {/* Left: file list + add */}
      <div className="flex w-72 shrink-0 flex-col border-r border-gray-200">
        <div className="flex items-center justify-between border-b border-gray-200 px-3 py-2">
          <span className="text-sm font-semibold text-gray-700">{t('list.title')}</span>
          {files.length > 0 && (
            <button onClick={clearFiles} className="text-xs text-gray-400 hover:text-red-600">
              {t('list.clear')}
            </button>
          )}
        </div>
        <div className="flex-1 overflow-y-auto">
          <FileList />
        </div>
        <div className="border-t border-gray-200 p-3">
          <Dropzone compact />
        </div>
      </div>

      {/* Right: detail */}
      <div className="flex-1 overflow-y-auto">
        {selected ? (
          <DiagnosisDetail entry={selected} />
        ) : (
          <div className="p-8 text-sm text-gray-400">{t('detail.selectPrompt')}</div>
        )}
      </div>
    </div>
  )
}
