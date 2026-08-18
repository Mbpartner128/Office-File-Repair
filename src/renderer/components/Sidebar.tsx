import { useTranslation } from 'react-i18next'
import { useAppStore, type View } from '../store/useAppStore'

const ITEMS: { view: View; key: string }[] = [
  { view: 'home', key: 'nav.home' },
  { view: 'repair', key: 'nav.repair' },
  { view: 'history', key: 'nav.history' },
  { view: 'settings', key: 'nav.settings' },
  { view: 'license', key: 'nav.license' },
]

export function Sidebar(): React.JSX.Element {
  const { t } = useTranslation()
  const view = useAppStore((s) => s.view)
  const setView = useAppStore((s) => s.setView)

  return (
    <nav className="flex w-48 flex-col border-r border-gray-200 bg-gray-50 p-3">
      <div className="px-2 pb-4 pt-1">
        <div className="text-sm font-semibold text-gray-900">{t('app.name')}</div>
      </div>
      {ITEMS.map((item) => (
        <button
          key={item.view}
          onClick={() => setView(item.view)}
          className={`mb-1 rounded px-3 py-2 text-left text-sm ${
            view === item.view
              ? 'bg-gray-900 text-white'
              : 'text-gray-700 hover:bg-gray-200'
          }`}
        >
          {t(item.key)}
        </button>
      ))}
    </nav>
  )
}
