import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  BUSINESS_TYPES,
  SUPPORTED_LANGUAGES,
  type BusinessType,
  type SupportedLanguage,
} from '@tillivo/shared';
import { authRepo } from '../../data/repos/authRepo';
import { useAuth } from './AuthContext';

export function OnboardingPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { session, refreshSession } = useAuth();
  const [savingType, setSavingType] = useState<BusinessType | null>(null);

  const currentLang: SupportedLanguage = (SUPPORTED_LANGUAGES as readonly string[]).includes(
    i18n.language,
  )
    ? (i18n.language as SupportedLanguage)
    : 'en';

  const handlePickType = async (businessType: BusinessType) => {
    if (!session || savingType) return;
    setSavingType(businessType);
    try {
      await authRepo.completeOnboarding({
        orgId: session.orgId,
        businessId: session.activeBusinessId,
        language: currentLang,
        businessType,
      });
      await refreshSession();
      navigate('/bill');
    } finally {
      setSavingType(null);
    }
  };

  return (
    <section className="mx-auto max-w-[540px]">
      <div className="rounded-lg border border-border bg-surface p-5 md:p-6 space-y-4">
        <div className="space-y-1">
          <h1 className="text-title text-ink">{t('onboarding.simpleTitle')}</h1>
          <p className="text-label text-ink-2">{t('onboarding.simpleHint')}</p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {BUSINESS_TYPES.map((type) => {
            const isPicking = savingType === type;
            return (
              <button
                key={type}
                type="button"
                disabled={Boolean(savingType)}
                onClick={() => void handlePickType(type)}
                className={`w-full text-left rounded-md border min-h-[52px] px-4 text-body font-medium transition-colors ${
                  isPicking
                    ? 'border-accent-border bg-accent-soft text-accent font-semibold'
                    : 'border-border bg-surface text-ink hover:border-accent-border hover:bg-accent-soft/50'
                }`}
              >
                {t(`onboarding.types.${type}`)}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
