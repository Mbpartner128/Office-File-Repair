import { useTranslation } from 'react-i18next'
import { Dropzone } from '../components/Dropzone'

export function HomeScreen(): React.JSX.Element {
  const { t } = useTranslation()
  return (
    <div className="mx-auto max-w-2xl p-8">
      <h1 className="text-xl font-bold text-gray-900">{t('home.heading')}</h1>
      <p className="mt-1 text-sm text-gray-500">{t('app.tagline')}</p>

      <div className="mt-6">
        <Dropzone />
      </div>

      <div className="mt-6">
        <div className="text-xs font-semibold uppercase tracking-wide text-gray-400">
          {t('home.supported')}
        </div>
        <div className="mt-2 flex gap-2">
          {['formats.excel', 'formats.word', 'formats.powerpoint'].map((k) => (
            <span key={k} className="rounded border border-gray-200 px-3 py-1 text-sm text-gray-700">
              {t(k)}
            </span>
          ))}
        </div>
      </div>

      <p className="mt-6 text-xs text-gray-400">{t('home.localNote')}</p>
    </div>
  )
}
