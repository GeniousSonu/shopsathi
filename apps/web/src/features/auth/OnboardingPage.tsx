import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, ArrowRight, Check } from 'lucide-react';
import {
  BUSINESS_TYPES,
  DEFAULT_COIN_RULES,
  SUPPORTED_LANGUAGES,
  getPreloadedCategories,
  type BusinessType,
  type SupportedLanguage,
} from '@shopsathi/shared';
import { authRepo } from '../../data/repos/authRepo';
import { setAppLanguage } from '../../i18n';
import { useAuth } from './AuthContext';

export function OnboardingPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { session, refreshSession } = useAuth();

  const [step, setStep] = useState(1);
  const [language, setLanguage] = useState<SupportedLanguage>(
    (SUPPORTED_LANGUAGES as readonly string[]).includes(i18n.language)
      ? (i18n.language as SupportedLanguage)
      : 'en',
  );
  const [businessType, setBusinessType] = useState<BusinessType>('shoe');
  const [upiId, setUpiId] = useState('');
  const [saving, setSaving] = useState(false);

  const handleLanguagePick = async (lang: SupportedLanguage) => {
    setLanguage(lang);
    await setAppLanguage(lang);
  };

  const handleFinish = async () => {
    if (!session) return;
    setSaving(true);
    try {
      await authRepo.completeOnboarding({
        orgId: session.orgId,
        businessId: session.activeBusinessId,
        language,
        businessType,
        upiId,
        coinRules: { ...DEFAULT_COIN_RULES },
      });
      await refreshSession();
      navigate('/bill');
    } finally {
      setSaving(false);
    }
  };

  const previewCategories = getPreloadedCategories(businessType);

  return (
    <section className="mx-auto max-w-[560px] space-y-4">
      <div className="rounded-md border border-border bg-surface p-4 space-y-4">
        <p className="text-caption font-medium text-ink-2">{t('onboarding.stepOf', { step })}</p>

        {step === 1 && (
          <div className="space-y-3">
            <h1 className="text-title text-ink">{t('onboarding.step1Title')}</h1>
            <div className="grid grid-cols-2 gap-2">
              {SUPPORTED_LANGUAGES.map((lang) => (
                <button
                  key={lang}
                  type="button"
                  onClick={() => void handleLanguagePick(lang)}
                  className={`rounded-md border min-h-touch px-3 text-body font-medium ${
                    language === lang
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border bg-surface text-ink'
                  }`}
                >
                  {t(`language.${lang}`)}
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-3">
            <h1 className="text-title text-ink">{t('onboarding.step2Title')}</h1>
            <p className="text-label text-ink-2">{t('onboarding.step2Hint')}</p>
            <div className="space-y-2">
              {BUSINESS_TYPES.map((type) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setBusinessType(type)}
                  className={`w-full text-left rounded-md border min-h-touch px-3 text-body font-medium ${
                    businessType === type
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-border bg-surface text-ink'
                  }`}
                >
                  {t(`onboarding.types.${type}`)}
                </button>
              ))}
            </div>
            <div className="rounded-sm bg-surface-2 p-3">
              <p className="text-caption text-ink-2 mb-1">{t('onboarding.categoriesPreview')}</p>
              <p className="text-label text-ink">{previewCategories.join(' · ')}</p>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <h1 className="text-title text-ink">{t('onboarding.step3Title')}</h1>
            <p className="text-label text-ink-2">{t('onboarding.step3Hint')}</p>
            <div>
              <label htmlFor="onboarding-upi" className="block text-label text-ink mb-1">
                {t('onboarding.upiPlaceholder')}
              </label>
              <input
                id="onboarding-upi"
                type="text"
                value={upiId}
                onChange={(e) => setUpiId(e.target.value)}
                className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
              />
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="space-y-3">
            <h1 className="text-title text-ink">{t('onboarding.step4Title')}</h1>
            <p className="text-label text-ink-2">{t('onboarding.step4Hint')}</p>
            <div className="rounded-md border border-border bg-surface-2 p-3 space-y-2">
              <p className="text-body font-medium text-ink">
                {t('onboarding.earnRule', {
                  coins: DEFAULT_COIN_RULES.earnCoins,
                  amount: DEFAULT_COIN_RULES.earnAmountPaise / 100,
                })}
              </p>
              <p className="text-label text-ink-2">
                {t('onboarding.redeemRule', {
                  value: DEFAULT_COIN_RULES.coinValuePaise / 100,
                  max: DEFAULT_COIN_RULES.maxRedeemCoins,
                })}
              </p>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 pt-2">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s - 1)}
              className="inline-flex items-center justify-center gap-2 rounded-md border border-border bg-surface min-h-touch px-4 text-body font-medium text-ink"
            >
              <ArrowLeft className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              <span>{t('onboarding.back')}</span>
            </button>
          ) : (
            <div />
          )}

          {step < 4 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-ink min-h-[56px] px-6 text-body font-semibold text-on-ink"
            >
              <span>{t('onboarding.next')}</span>
              <ArrowRight className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleFinish()}
              className="inline-flex items-center justify-center gap-2 rounded-md bg-ink min-h-[56px] px-6 text-body font-semibold text-on-ink"
            >
              <Check className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              <span>{t('onboarding.finish')}</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

