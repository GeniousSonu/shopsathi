import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import { BRAND, SUPPORTED_LANGUAGES, type SupportedLanguage } from '@tillivo/shared';
import en from './locales/en.json';
import hi from './locales/hi.json';
import bn from './locales/bn.json';
import or from './locales/or.json';

const STORAGE_KEY = 'tillivo_language';

function getInitialLanguage(): SupportedLanguage {
  if (typeof window === 'undefined') return 'en';
  const legacyKey = ['shop', 'sathi_language'].join('');
  const legacy = window.localStorage.getItem(legacyKey);
  if (legacy && !window.localStorage.getItem(STORAGE_KEY)) {
    window.localStorage.setItem(STORAGE_KEY, legacy);
    window.localStorage.removeItem(legacyKey);
  }
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored && (SUPPORTED_LANGUAGES as readonly string[]).includes(stored)) {
    return stored as SupportedLanguage;
  }
  return 'en';
}

export function setAppLanguage(lang: SupportedLanguage): Promise<void> {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(STORAGE_KEY, lang);
    document.documentElement.lang = lang;
  }
  return i18n.changeLanguage(lang).then(() => undefined);
}

const initialLng = getInitialLanguage();
if (typeof document !== 'undefined') {
  document.documentElement.lang = initialLng;
}

void i18n.use(initReactI18next).init({
  resources: {
    en: { translation: en },
    hi: { translation: hi },
    bn: { translation: bn },
    or: { translation: or },
  },
  lng: initialLng,
  fallbackLng: 'en',
  interpolation: {
    escapeValue: false,
    defaultVariables: { brand: BRAND.name },
  },
});

export default i18n;
