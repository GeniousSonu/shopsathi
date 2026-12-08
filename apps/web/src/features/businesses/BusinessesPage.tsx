import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Building2, Check, Plus } from 'lucide-react';
import { BUSINESS_TYPES, type BusinessType } from '@tillivo/shared';
import { useAuth } from '../auth/AuthContext';
import { businessRepo } from '../../data/repos/businessRepo';
import type { LocalBusiness } from '../../lib/db';

export function BusinessesPage() {
  const { t } = useTranslation();
  const { session, refreshSession } = useAuth();
  const [businesses, setBusinesses] = useState<LocalBusiness[]>([]);
  const [showAdd, setShowAdd] = useState(false);
  const [name, setName] = useState('');
  const [type, setType] = useState<BusinessType>('nursery');
  const [upiId, setUpiId] = useState('');

  const load = useCallback(async () => {
    if (!session) return;
    const list = await businessRepo.listBusinesses(session.orgId);
    setBusinesses(list);
  }, [session]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || name.trim().length < 2) return;
    const created = await businessRepo.createBusiness({
      orgId: session.orgId,
      name,
      type,
      upiId,
    });
    await businessRepo.switchActiveBusiness(created.id);
    await refreshSession();
    setName('');
    setUpiId('');
    setShowAdd(false);
    await load();
  };

  const handleSwitch = async (businessId: string) => {
    await businessRepo.switchActiveBusiness(businessId);
    await refreshSession();
  };

  return (
    <section className="mx-auto max-w-[900px] space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-title text-ink">{t('more.businesses')}</h1>
        <button
          type="button"
          onClick={() => setShowAdd((s) => !s)}
          className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover px-3 min-h-touch text-label font-semibold text-on-accent"
        >
          <Plus className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          <span>{t('businesses.add')}</span>
        </button>
      </div>

      {showAdd && (
        <form
          onSubmit={(e) => void handleAdd(e)}
          className="rounded-md border border-border bg-surface p-4 space-y-3"
        >
          <div>
            <label htmlFor="biz-name" className="block text-label text-ink mb-1">
              {t('auth.shopName')}
            </label>
            <input
              id="biz-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
          </div>

          <div>
            <label htmlFor="biz-type" className="block text-label text-ink mb-1">
              {t('businesses.type')}
            </label>
            <select
              id="biz-type"
              value={type}
              onChange={(e) => setType(e.target.value as BusinessType)}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            >
              {BUSINESS_TYPES.map((bt) => (
                <option key={bt} value={bt}>
                  {t(`onboarding.types.${bt}`)}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="biz-upi" className="block text-label text-ink mb-1">
              {t('onboarding.upiPlaceholder')}
            </label>
            <input
              id="biz-upi"
              type="text"
              value={upiId}
              onChange={(e) => setUpiId(e.target.value)}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
          </div>

          <button
            type="submit"
            className="w-full rounded-md bg-accent hover:bg-accent-hover min-h-touch text-body font-semibold text-on-accent"
          >
            {t('businesses.save')}
          </button>
        </form>
      )}

      <ul className="divide-y divide-border rounded-md border border-border bg-surface">
        {businesses.map((biz) => {
          const isActive = biz.id === session?.activeBusinessId;
          return (
            <li key={biz.id} className="p-3 flex items-center justify-between gap-3 min-h-[56px]">
              <div className="flex items-center gap-3 min-w-0">
                <Building2
                  className="h-5 w-5 text-ink-2 shrink-0"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <div className="min-w-0">
                  <p className="text-body font-medium text-ink truncate">{biz.name}</p>
                  <p className="text-caption text-ink-2">
                    {biz.code} · {t(`onboarding.types.${biz.type}`)}
                  </p>
                </div>
              </div>

              {isActive ? (
                <span className="inline-flex items-center gap-1 rounded-sm bg-accent-soft px-2.5 h-8 text-caption font-medium text-accent">
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>{t('businesses.active')}</span>
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => void handleSwitch(biz.id)}
                  className="rounded-md border border-border bg-surface px-3 min-h-touch text-label text-ink"
                >
                  {t('businesses.switch')}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
