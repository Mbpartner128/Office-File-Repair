import { useTranslation } from 'react-i18next'

export function HistoryScreen(): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <div className="max-w-xl p-8">
      <h1 className="text-lg font-bold text-gray-900">{t('history.title')}</h1>
      <p className="mt-4 text-sm text-gray-400">{t('history.empty')}</p>
    </div>
  )
}
