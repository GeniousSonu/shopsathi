import { Languages } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SUPPORTED_LANGUAGES, type SupportedLanguage } from '@shopsathi/shared';
import { setAppLanguage } from '../i18n';
import { db } from '../lib/db';

export function LanguageSwitcher() {
  const { t, i18n } = useTranslation();
  const currentLang = (SUPPORTED_LANGUAGES as readonly string[]).includes(i18n.language)
    ? (i18n.language as SupportedLanguage)
    : 'en';

  const handleChange = async (nextLang: SupportedLanguage) => {
    await setAppLanguage(nextLang);
    await db.preferences
      .put({
        key: 'language',
        value: nextLang,
        updatedAt: new Date().toISOString(),
      })
      .catch(() => {
        // Ignore IndexedDB errors in restricted contexts
      });
  };

  return (
    <label className="inline-flex items-center gap-2 rounded-md border border-border bg-surface px-3 py-2 min-h-touch text-sm font-medium text-text">
      <Languages className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
      <span className="sr-only">{t('language.label')}</span>
      <select
        aria-label={t('language.label')}
        value={currentLang}
        onChange={(e) => void handleChange(e.target.value as SupportedLanguage)}
        className="bg-transparent text-text focus:outline-none min-h-[2rem] cursor-pointer"
      >
        {SUPPORTED_LANGUAGES.map((code) => (
          <option key={code} value={code}>
            {t(`language.${code}`)}
          </option>
        ))}
      </select>
    </label>
  );
}

