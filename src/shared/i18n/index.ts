import { getLocales } from 'expo-localization';
import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';

import de from './de.json';
import en from './en.json';
import id from './id.json';

export type SupportedLocale = 'id' | 'en' | 'de';

export function detectInitialLocale(): SupportedLocale {
  const locales = getLocales();
  const languageCode = locales[0]?.languageCode?.toLowerCase() ?? '';
  if (languageCode.startsWith('de')) return 'de';
  if (languageCode.startsWith('en')) return 'en';
  return 'id';
}

export const resources = {
  id: { translation: id },
  en: { translation: en },
  de: { translation: de },
} as const;

const i18n = createInstance();

if (!i18n.isInitialized) {
  void i18n.use(initReactI18next).init({
    resources,
    lng: detectInitialLocale(),
    fallbackLng: 'id',
    interpolation: {
      escapeValue: false,
    },
  });
}

export default i18n;
