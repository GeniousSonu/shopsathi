import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Shield, UserPlus } from 'lucide-react';
import { DEFAULT_MAX_DISCOUNT_PERCENT } from '@tillivo/shared';
import { useAuth } from '../auth/AuthContext';
import { authRepo } from '../../data/repos/authRepo';
import { staffRepo } from '../../data/repos/staffRepo';
import type { LocalAuditLog, LocalAuthAccount, LocalBusiness } from '../../lib/db';

export function StaffPage() {
  const { t } = useTranslation();
  const { session, business } = useAuth();

  const [staffList, setStaffList] = useState<LocalAuthAccount[]>([]);
  const [businesses, setBusinesses] = useState<LocalBusiness[]>([]);
  const [auditRows, setAuditRows] = useState<LocalAuditLog[]>([]);
  const [showAdd, setShowAdd] = useState(false);

  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [pin, setPin] = useState('');
  const [role, setRole] = useState<'manager' | 'cashier'>('cashier');
  const [businessId, setBusinessId] = useState<string>('');
  const [maxDiscount, setMaxDiscount] = useState('10');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!session) return;
    const [list, bizList, audit] = await Promise.all([
      staffRepo.listStaff(session.orgId),
      authRepo.listBusinesses(session.orgId),
      staffRepo.listAuditLog(session.orgId),
    ]);
    setStaffList(list);
    setBusinesses(bizList);
    setAuditRows(audit);
  }, [session]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !business) return;
    setError(null);
    if (!displayName.trim() || username.trim().length < 2 || !/^\d{6}$/.test(pin)) {
      setError(t('staff.errors.invalidInput'));
      return;
    }
    try {
      await staffRepo.createStaff(
        {
          orgId: session.orgId,
          businessId: businessId || business.id,
          shopCode: business.code,
          displayName,
          username,
          pin,
          role,
          maxDiscountPercent: Number.parseInt(maxDiscount || '10', 10) || 10,
        },
        session.userId,
      );
      setDisplayName('');
      setUsername('');
      setPin('');
      setShowAdd(false);
      await load();
    } catch (err) {
      setError(t(err instanceof Error ? err.message : 'auth.errors.staffCreateFailed'));
    }
  };

  const handleToggleActive = async (acc: LocalAuthAccount) => {
    if (!session) return;
    await staffRepo.setStaffActive(session.orgId, acc.id, !acc.active, session.userId);
    await load();
  };

  return (
    <section className="mx-auto max-w-[900px] space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-title text-ink">{t('staff.title')}</h1>
        <button
          type="button"
          onClick={() => setShowAdd((s) => !s)}
          className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover px-3 min-h-touch text-label font-semibold text-on-accent"
        >
          <UserPlus className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          <span>{t('staff.add')}</span>
        </button>
      </div>

      {business && (
        <div className="rounded-md border border-border bg-surface-2 p-3">
          <p className="text-caption text-ink-2">{t('auth.recoveryShopCode')}</p>
          <p className="text-heading text-ink tabular-nums">{business.code}</p>
        </div>
      )}

      {showAdd && (
        <form
          onSubmit={(e) => void handleCreate(e)}
          className="rounded-md border border-border bg-surface p-4 space-y-3"
        >
          {error && (
            <div
              role="alert"
              className="rounded-sm bg-danger-soft px-3 py-2 text-label text-danger"
            >
              {error}
            </div>
          )}

          <div>
            <label htmlFor="staff-name" className="block text-label text-ink mb-1">
              {t('staff.name')}
            </label>
            <input
              id="staff-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="staff-user" className="block text-label text-ink mb-1">
                {t('auth.username')}
              </label>
              <input
                id="staff-user"
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
              />
            </div>

            <div>
              <label htmlFor="staff-pin-new" className="block text-label text-ink mb-1">
                {t('auth.pin')}
              </label>
              <input
                id="staff-pin-new"
                type="password"
                inputMode="numeric"
                maxLength={6}
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink tabular-nums"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="staff-role" className="block text-label text-ink mb-1">
                {t('staff.role')}
              </label>
              <select
                id="staff-role"
                value={role}
                onChange={(e) => {
                  const next = e.target.value as 'manager' | 'cashier';
                  setRole(next);
                  setMaxDiscount(String(DEFAULT_MAX_DISCOUNT_PERCENT[next]));
                }}
                className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
              >
                <option value="cashier">{t('staff.roles.cashier')}</option>
                <option value="manager">{t('staff.roles.manager')}</option>
              </select>
            </div>

            <div>
              <label htmlFor="staff-max-disc" className="block text-label text-ink mb-1">
                {t('staff.maxDiscount')}
              </label>
              <input
                id="staff-max-disc"
                type="number"
                min={0}
                max={100}
                value={maxDiscount}
                onChange={(e) => setMaxDiscount(e.target.value)}
                className="w-full h-12 rounded-md border border-border bg-surface px-3 text-right text-body text-ink tabular-nums"
              />
            </div>
          </div>

          {businesses.length > 1 && (
            <div>
              <label htmlFor="staff-biz" className="block text-label text-ink mb-1">
                {t('staff.businessAccess')}
              </label>
              <select
                id="staff-biz"
                value={businessId}
                onChange={(e) => setBusinessId(e.target.value)}
                className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
              >
                {businesses.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.code})
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="submit"
            className="w-full rounded-md bg-accent hover:bg-accent-hover min-h-touch text-body font-semibold text-on-accent"
          >
            {t('staff.save')}
          </button>
        </form>
      )}

      {staffList.length === 0 ? (
        <div className="rounded-md border border-border bg-surface p-6 text-center text-body text-ink-2">
          {t('staff.empty')}
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border bg-surface">
          {staffList.map((acc) => (
            <li key={acc.id} className="p-3 flex items-center justify-between gap-3 min-h-[56px]">
              <div className="min-w-0">
                <p className="text-body font-medium text-ink truncate">{acc.displayName}</p>
                <p className="text-caption text-ink-2">
                  {acc.username} · {t(`staff.roles.${acc.role}`)} · {acc.maxDiscountPercent}%
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleToggleActive(acc)}
                className={`shrink-0 rounded-sm border px-3 h-9 text-caption font-medium ${
                  acc.active
                    ? 'border-border bg-surface text-danger'
                    : 'border-border bg-success-soft text-success'
                }`}
              >
                {acc.active ? t('staff.disable') : t('staff.enable')}
              </button>
            </li>
          ))}
        </ul>
      )}

      {auditRows.length > 0 && (
        <div className="rounded-md border border-border bg-surface p-4 space-y-2">
          <div className="flex items-center gap-2">
            <Shield className="h-5 w-5 text-ink-2" strokeWidth={1.75} aria-hidden="true" />
            <h2 className="text-heading text-ink">{t('staff.activityTitle')}</h2>
          </div>
          <ul className="divide-y divide-border">
            {auditRows.slice(0, 10).map((row) => (
              <li key={row.id} className="py-2 text-caption text-ink-2 flex justify-between">
                <span>{row.action}</span>
                <span className="tabular-nums">{new Date(row.createdAt).toLocaleTimeString()}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
