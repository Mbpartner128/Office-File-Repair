import { useTranslation } from 'react-i18next'

export function LicenseScreen(): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <div className="max-w-xl p-8">
      <h1 className="text-lg font-bold text-gray-900">{t('license.title')}</h1>
      <div className="mt-4 rounded-md border border-gray-200 p-4">
        <div className="text-xs uppercase tracking-wide text-gray-400">{t('license.edition')}</div>
        <div className="mt-1 text-base font-semibold text-gray-900">{t('license.free')}</div>
        <p className="mt-2 text-sm text-gray-600">{t('license.freeDesc')}</p>
        <p className="mt-3 text-xs text-gray-400">{t('license.proComing')}</p>
      </div>
    </div>
  )
}
