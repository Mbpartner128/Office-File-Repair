import { useState, type DragEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useAppStore } from '../store/useAppStore'

/**
 * Drag-and-drop target. Critically, the renderer only extracts PATH STRINGS
 * from dropped files (via the preload webUtils bridge) — never file contents
 * (dev prompt §6).
 */
export function Dropzone({ compact = false }: { compact?: boolean }): React.JSX.Element {
  const { t } = useTranslation()
  const addPaths = useAppStore((s) => s.addPaths)
  const [over, setOver] = useState(false)

  function onDrop(e: DragEvent<HTMLDivElement>): void {
    e.preventDefault()
    setOver(false)
    const paths: string[] = []
    for (const file of Array.from(e.dataTransfer.files)) {
      try {
        const p = window.api.getPathForFile(file)
        if (p) paths.push(p)
      } catch {
        /* ignore files we can't resolve a path for */
      }
    }
    if (paths.length) addPaths(paths)
  }

  async function onSelect(): Promise<void> {
    const paths = await window.api.openFiles()
    if (paths.length) addPaths(paths)
  }

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      className={`flex flex-col items-center justify-center rounded-lg border-2 border-dashed text-center transition-colors ${
        compact ? 'p-6' : 'p-12'
      } ${over ? 'border-gray-900 bg-gray-50' : 'border-gray-300'}`}
    >
      <p className={`font-medium text-gray-700 ${compact ? 'text-sm' : 'text-lg'}`}>
        {t('home.dropTitle')}
      </p>
      <p className="mt-2 text-xs text-gray-400">{t('home.dropHint')}</p>
      <button
        onClick={() => void onSelect()}
        className="mt-3 rounded bg-gray-900 px-4 py-2 text-sm text-white hover:bg-gray-700"
      >
        {t('home.selectButton')}
      </button>
    </div>
  )
}
