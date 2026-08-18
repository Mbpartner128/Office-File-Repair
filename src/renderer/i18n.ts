import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import ja from './locales/ja.json'
import en from './locales/en.json'

/**
 * i18next setup. Resource-file based per spec §7. First-run language follows the
 * OS/browser locale (§5): Japanese on ja-* locales, English otherwise. A proper
 * main-process `app.getLocale()` hand-off and a persisted user choice arrive
 * with the Settings screen in Phase 5.
 */
const initialLang = (navigator.language || 'en').toLowerCase().startsWith('ja') ? 'ja' : 'en'

void i18n.use(initReactI18next).init({
  resources: {
    ja: { translation: ja },
    en: { translation: en },
  },
  lng: initialLang,
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
})

export default i18n
