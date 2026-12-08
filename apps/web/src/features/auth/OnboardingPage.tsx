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
} from '@tillivo/shared';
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
    <section className="mx-auto max-w-[540px]">
      <div className="rounded-lg border border-border bg-surface overflow-hidden">
        <div className="p-5 md:p-6 space-y-5">
          {/* 4-segment purple progress bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-caption font-medium text-ink-2">
              <span>{t('onboarding.stepOf', { step })}</span>
              <span className="tabular-nums">{Math.round((step / 4) * 100)}%</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
              {[1, 2, 3, 4].map((idx) => (
                <div
                  key={idx}
                  className={`h-1.5 rounded-full transition-colors ${
                    idx <= step ? 'bg-accent' : 'bg-surface-2'
                  }`}
                />
              ))}
            </div>
          </div>

          {step === 1 && (
            <div className="space-y-3">
              <h1 className="text-title text-ink">{t('onboarding.step1Title')}</h1>
              <div className="grid grid-cols-2 gap-2.5">
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => void handleLanguagePick(lang)}
                    className={`rounded-md border min-h-[52px] px-3 text-body font-medium transition-colors indic-optical ${
                      language === lang
                        ? 'border-accent-border bg-accent-soft text-accent font-semibold'
                        : 'border-border bg-surface text-ink hover:bg-surface-2'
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
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {BUSINESS_TYPES.map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setBusinessType(type)}
                    className={`w-full text-left rounded-md border min-h-[48px] px-3.5 text-label font-medium transition-colors ${
                      businessType === type
                        ? 'border-accent-border bg-accent-soft text-accent font-semibold'
                        : 'border-border bg-surface text-ink hover:bg-surface-2'
                    }`}
                  >
                    {t(`onboarding.types.${type}`)}
                  </button>
                ))}
              </div>
              <div className="rounded-md bg-surface-2 p-3">
                <p className="text-caption font-medium text-ink-2 mb-1">
                  {t('onboarding.categoriesPreview')}
                </p>
                <p className="text-label text-ink">{previewCategories.join(' · ')}</p>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <h1 className="text-title text-ink">{t('onboarding.step3Title')}</h1>
              <p className="text-label text-ink-2">{t('onboarding.step3Hint')}</p>
              <div>
                <label htmlFor="onboarding-upi" className="block text-label font-medium text-ink mb-1">
                  UPI ID
                </label>
                <input
                  id="onboarding-upi"
                  type="text"
                  placeholder={t('onboarding.upiPlaceholder')}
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
              <div className="rounded-md border border-border bg-surface-2 p-3.5 space-y-2">
                <p className="text-body font-medium text-ink tabular-nums">
                  {t('onboarding.earnRule', {
                    coins: DEFAULT_COIN_RULES.earnCoins,
                    amount: DEFAULT_COIN_RULES.earnAmountPaise / 100,
                  })}
                </p>
                <p className="text-label text-ink-2 tabular-nums">
                  {t('onboarding.redeemRule', {
                    value: DEFAULT_COIN_RULES.coinValuePaise / 100,
                    max: DEFAULT_COIN_RULES.maxRedeemCoins,
                  })}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Sticky footer inside onboarding card */}
        <div className="border-t border-border bg-surface-2/60 px-5 py-3.5 flex items-center justify-between gap-3">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s - 1)}
              className="inline-flex items-center gap-2 rounded-md border border-border bg-surface px-4 min-h-touch text-label font-medium text-ink"
            >
              <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{t('onboarding.back')}</span>
            </button>
          ) : (
            <div />
          )}

          {step < 4 ? (
            <button
              type="button"
              onClick={() => setStep((s) => s + 1)}
              className="inline-flex items-center gap-2 rounded-md bg-accent hover:bg-accent-hover px-5 min-h-touch text-label font-semibold text-on-accent transition-colors"
            >
              <span>{t('onboarding.next')}</span>
              <ArrowRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleFinish()}
              className="inline-flex items-center gap-2 rounded-md bg-accent hover:bg-accent-hover px-5 min-h-touch text-label font-semibold text-on-accent transition-colors disabled:opacity-50"
            >
              <Check className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{t('onboarding.finish')}</span>
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
