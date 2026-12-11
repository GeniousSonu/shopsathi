import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Info, Plus, Search, UserPlus } from 'lucide-react';
import { formatINR } from '@tillivo/shared';
import { useAuth } from '../auth/AuthContext';
import { customerRepo } from '../../data/repos/customerRepo';
import type { LocalCustomer } from '../../lib/db';

interface CustomerListRow {
  customer: LocalCustomer;
  coinBalance: number;
  isOverdraft: boolean;
  creditDuePaise: number;
  lastVisitAt: string | null;
  totalSpentPaise: number;
}

export function CustomersPage() {
  const { t, i18n } = useTranslation();
  const { session } = useAuth();

  const [rows, setRows] = useState<CustomerListRow[]>([]);
  const [search, setSearch] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [whatsappOk, setWhatsappOk] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // A number that is already saved opens that customer instead of renaming them.
  const [existing, setExisting] = useState<LocalCustomer | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!session || phone.replace(/\D/g, '').length < 10) {
      setExisting(null);
      return;
    }
    let cancelled = false;
    void customerRepo.findByPhone(session.orgId, phone).then((c) => {
      if (!cancelled) setExisting(c);
    });
    return () => {
      cancelled = true;
    };
  }, [session, phone]);

  const load = useCallback(async () => {
    if (!session) return;
    const list = await customerRepo.searchCustomers(session.orgId, search);
    setRows(list);
  }, [session, search]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || saving || existing) return;
    setError(null);
    setSaving(true);
    try {
      await customerRepo.upsertCustomer({
        orgId: session.orgId,
        phone,
        name,
        whatsappOk,
      });
      setPhone('');
      setName('');
      setShowAdd(false);
      await load();
    } catch {
      setError(t('customers.errors.invalidPhone'));
    } finally {
      setSaving(false);
    }
  };

  const locale = `${i18n.language}-IN`;
  const visitFmt = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  return (
    <section className="mx-auto max-w-[1280px] space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-title text-ink">{t('customers.title')}</h1>
        <button
          type="button"
          onClick={() => setShowAdd((s) => !s)}
          className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover px-3 min-h-touch text-label font-semibold text-on-accent"
        >
          <UserPlus className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          <span>{t('customers.add')}</span>
        </button>
      </div>

      {showAdd && (
        <form
          onSubmit={(e) => void handleAdd(e)}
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
            <label htmlFor="cust-phone" className="block text-label text-ink mb-1">
              {t('customers.phone')}
            </label>
            <input
              id="cust-phone"
              type="tel"
              inputMode="numeric"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink tabular-nums"
            />
            {existing && (
              <div
                role="status"
                className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-warning/30 bg-warning-soft p-3"
              >
                <p className="flex items-start gap-2 text-label text-ink">
                  <Info className="mt-0.5 h-4 w-4 shrink-0 text-warning" aria-hidden="true" />
                  {t('customers.alreadySaved', { name: existing.name || existing.phone })}
                </p>
                <Link
                  to={`/customers/${existing.id}`}
                  className="rounded-md bg-accent px-3 min-h-touch inline-flex items-center text-label font-semibold text-on-accent"
                >
                  {t('customers.openCustomer')}
                </Link>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="cust-name" className="block text-label text-ink mb-1">
              {t('customers.nameOptional')}
            </label>
            <input
              id="cust-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
          </div>

          <label className="flex items-center gap-3 min-h-touch cursor-pointer">
            <input
              type="checkbox"
              checked={whatsappOk}
              onChange={(e) => setWhatsappOk(e.target.checked)}
              className="h-5 w-5 accent-accent"
            />
            <span className="text-label text-ink">{t('customers.whatsappConsent')}</span>
          </label>

          <button
            type="submit"
            disabled={saving || Boolean(existing)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover disabled:opacity-50 min-h-touch px-4 text-body font-semibold text-on-accent"
          >
            <Plus className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('customers.save')}</span>
          </button>
        </form>
      )}

      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-3.5 h-5 w-5 text-ink-3"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <input
          type="search"
          aria-label={t('customers.searchPlaceholder')}
          placeholder={t('customers.searchPlaceholder')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full h-12 rounded-md border border-border bg-surface pl-10 pr-3 text-body text-ink"
        />
      </div>

      {rows.length === 0 ? (
        <div className="rounded-md border border-border bg-surface p-6 text-center text-body text-ink-2">
          {t('customers.empty')}
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border bg-surface">
          {rows.map(
            ({
              customer,
              coinBalance,
              isOverdraft,
              creditDuePaise,
              lastVisitAt,
              totalSpentPaise,
            }) => (
              <li key={customer.id}>
                <Link
                  to={`/customers/${customer.id}`}
                  className="p-3 flex items-center justify-between gap-3 min-h-[56px]"
                >
                  <div className="min-w-0">
                    <p className="text-body font-medium text-ink truncate">
                      {customer.name || customer.phone}
                    </p>
                    <p className="text-caption text-ink-2 tabular-nums">
                      {[
                        customer.name ? customer.phone : null,
                        lastVisitAt
                          ? t('customers.lastVisit', {
                              date: visitFmt.format(new Date(lastVisitAt)),
                            })
                          : t('customers.noVisitsYet'),
                        totalSpentPaise > 0
                          ? t('customers.spent', {
                              amount: formatINR(totalSpentPaise, { locale: i18n.language }),
                            })
                          : null,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>

                  <div className="text-right shrink-0 space-y-0.5">
                    <span
                      className={`inline-block rounded-sm px-2 py-0.5 text-caption font-medium tabular-nums ${
                        isOverdraft ? 'bg-danger-soft text-danger' : 'bg-accent-soft text-accent'
                      }`}
                    >
                      {t('customers.coinsCount', { count: coinBalance })}
                    </span>
                    {creditDuePaise > 0 && (
                      <p className="text-caption text-warning tabular-nums">
                        {t('customers.dueShort', {
                          amount: formatINR(creditDuePaise, { locale: i18n.language }),
                        })}
                      </p>
                    )}
                  </div>
                </Link>
              </li>
            ),
          )}
        </ul>
      )}
    </section>
  );
}
