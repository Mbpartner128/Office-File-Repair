import { useTranslation } from 'react-i18next'
import { useAppStore, type Lang } from '../store/useAppStore'

export function SettingsScreen(): React.JSX.Element {
  const { t } = useTranslation()
  const language = useAppStore((s) => s.language)
  const setLanguage = useAppStore((s) => s.setLanguage)

  const options: { value: Lang; key: string }[] = [
    { value: 'ja', key: 'settings.langJa' },
    { value: 'en', key: 'settings.langEn' },
  ]

  return (
    <div className="max-w-xl p-8">
      <h1 className="text-lg font-bold text-gray-900">{t('settings.title')}</h1>

      <section className="mt-6">
        <div className="text-sm font-semibold text-gray-700">{t('settings.language')}</div>
        <div className="mt-2 space-y-2">
          {options.map((o) => (
            <label key={o.value} className="flex cursor-pointer items-center gap-2 text-sm">
              <input
                type="radio"
                name="language"
                checked={language === o.value}
                onChange={() => setLanguage(o.value)}
              />
              {t(o.key)}
            </label>
          ))}
        </div>
      </section>
    </div>
  )
}
