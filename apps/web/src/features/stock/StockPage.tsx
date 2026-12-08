import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ClipboardCheck, Download, PackageMinus, PackagePlus, Upload } from 'lucide-react';
import { BRAND, hasPermission } from '@tillivo/shared';
import { useAuth } from '../auth/AuthContext';
import { catalogRepo, type VariantWithProduct } from '../../data/repos/catalogRepo';
import { STOCK_CSV_TEMPLATE, stockRepo } from '../../data/repos/stockRepo';
import type { StockMovementReason } from '../../lib/db';

export function StockPage() {
  const { t } = useTranslation();
  const { session } = useAuth();

  const [items, setItems] = useState<VariantWithProduct[]>([]);
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [countMode, setCountMode] = useState(false);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [activeAdjust, setActiveAdjust] = useState<{
    variantId: string;
    name: string;
    reason: StockMovementReason;
  } | null>(null);
  const [adjustQty, setAdjustQty] = useState('1');
  const [adjustNote, setAdjustNote] = useState('');
  const [csvStatus, setCsvStatus] = useState<string | null>(null);

  const membership = session
    ? {
        role: session.role,
        active: true,
        permissions: session.permissions,
        maxDiscountPercent: session.maxDiscountPercent,
      }
    : null;
  const canAdjust = hasPermission(membership, 'can_adjust_stock');
  const canViewCost = hasPermission(membership, 'can_view_cost_profit');

  const load = useCallback(async () => {
    if (!session) return;
    const list = await catalogRepo.listVariantsWithProducts(session.activeBusinessId, canViewCost);
    setItems(list);
  }, [session, canViewCost]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = lowStockOnly ? items.filter((i) => i.onHand <= i.variant.reorderLevel) : items;

  const handleApplyAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!session || !activeAdjust) return;
    const rawQty = Math.abs(Number.parseInt(adjustQty || '0', 10) || 0);
    if (rawQty === 0) return;

    const qtyDelta =
      activeAdjust.reason === 'damage'
        ? -rawQty
        : activeAdjust.reason === 'purchase'
          ? rawQty
          : Number.parseInt(adjustQty || '0', 10) || 0;

    if (qtyDelta === 0) return;

    await stockRepo.recordMovement({
      businessId: session.activeBusinessId,
      variantId: activeAdjust.variantId,
      qtyDelta,
      reason: activeAdjust.reason,
      note: adjustNote,
      userId: session.userId,
    });
    setActiveAdjust(null);
    setAdjustQty('1');
    setAdjustNote('');
    await load();
  };

  const handleApplyCount = async () => {
    if (!session) return;
    const entries = items
      .filter((i) => counts[i.variant.id] !== undefined)
      .map((i) => ({
        variantId: i.variant.id,
        expectedQty: i.onHand,
        countedQty: counts[i.variant.id] ?? i.onHand,
      }));
    await stockRepo.applyStockCount(session.activeBusinessId, session.userId, entries);
    setCountMode(false);
    setCounts({});
    await load();
  };

  const handleDownloadTemplate = () => {
    const blob = new Blob([STOCK_CSV_TEMPLATE], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${BRAND.slug}-opening-stock.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!session) return;
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = await stockRepo.importOpeningStockCsv(
      session.activeBusinessId,
      session.userId,
      text,
    );
    setCsvStatus(t('stock.csvResult', { applied: res.applied, skipped: res.skipped }));
    await load();
  };

  return (
    <section className="mx-auto max-w-[1280px] space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-title text-ink">{t('stock.title')}</h1>
        {canAdjust && (
          <button
            type="button"
            onClick={() => setCountMode((c) => !c)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-3 min-h-touch text-label ${
              countMode
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-surface text-ink'
            }`}
          >
            <ClipboardCheck className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            <span>{countMode ? t('stock.exitCount') : t('stock.countMode')}</span>
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setLowStockOnly((v) => !v)}
          className={`rounded-sm border px-3 h-9 text-label ${
            lowStockOnly
              ? 'border-warning bg-warning-soft text-warning'
              : 'border-border bg-surface text-ink-2'
          }`}
        >
          {t('stock.lowStockOnly')}
        </button>

        {canAdjust && (
          <>
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-surface px-3 h-9 text-label text-ink-2"
            >
              <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{t('stock.csvTemplate')}</span>
            </button>

            <label className="inline-flex items-center gap-1.5 rounded-sm border border-border bg-surface px-3 h-9 text-label text-ink-2 cursor-pointer">
              <Upload className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              <span>{t('stock.csvImport')}</span>
              <input
                type="file"
                accept=".csv,text/csv"
                onChange={(e) => void handleCsvUpload(e)}
                className="sr-only"
              />
            </label>
          </>
        )}
      </div>

      {csvStatus && (
        <div role="status" className="rounded-sm bg-success-soft px-3 py-2 text-label text-success">
          {csvStatus}
        </div>
      )}

      {activeAdjust && (
        <form
          onSubmit={(e) => void handleApplyAdjust(e)}
          className="rounded-md border border-border bg-surface p-4 space-y-3"
        >
          <p className="text-heading text-ink">
            {activeAdjust.name} — {t(`stock.reasons.${activeAdjust.reason}`)}
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="adjust-qty" className="block text-label text-ink mb-1">
                {t('stock.qty')}
              </label>
              <input
                id="adjust-qty"
                type="number"
                inputMode="numeric"
                value={adjustQty}
                onChange={(e) => setAdjustQty(e.target.value)}
                className="w-full h-12 rounded-md border border-border bg-surface px-3 text-right text-body text-ink tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="adjust-note" className="block text-label text-ink mb-1">
                {t('stock.note')}
              </label>
              <input
                id="adjust-note"
                type="text"
                value={adjustNote}
                onChange={(e) => setAdjustNote(e.target.value)}
                className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
              />
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              className="flex-1 rounded-md bg-accent hover:bg-accent-hover min-h-touch px-4 text-label font-semibold text-on-accent"
            >
              {t('stock.apply')}
            </button>
            <button
              type="button"
              onClick={() => setActiveAdjust(null)}
              className="rounded-md border border-border bg-surface min-h-touch px-4 text-label text-ink"
            >
              {t('stock.cancel')}
            </button>
          </div>
        </form>
      )}

      <ul className="divide-y divide-border rounded-md border border-border bg-surface">
        {filtered.map(({ variant, product, onHand }) => {
          const isLow = onHand <= variant.reorderLevel;
          return (
            <li
              key={variant.id}
              className="p-3 flex items-center justify-between gap-3 min-h-[56px]"
            >
              <div className="min-w-0">
                <p className="text-body font-medium text-ink truncate">{product.name}</p>
                <p className="text-caption text-ink-2 truncate">
                  {[variant.attributes.size, variant.attributes.color, variant.barcode]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>

              {countMode ? (
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-caption text-ink-2 tabular-nums">
                    {t('stock.expected', { qty: onHand })}
                  </span>
                  <input
                    type="number"
                    aria-label={t('stock.countedFor', { name: product.name })}
                    value={counts[variant.id] ?? onHand}
                    onChange={(e) =>
                      setCounts((prev) => ({
                        ...prev,
                        [variant.id]: Number.parseInt(e.target.value || '0', 10) || 0,
                      }))
                    }
                    className="w-20 h-12 rounded-md border border-border bg-surface px-2 text-right text-body text-ink tabular-nums"
                  />
                </div>
              ) : (
                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`rounded-sm px-2 py-1 text-caption font-medium tabular-nums ${
                      isLow ? 'bg-warning-soft text-warning' : 'bg-surface-2 text-ink'
                    }`}
                  >
                    {onHand}
                  </span>
                  {canAdjust && (
                    <>
                      <button
                        type="button"
                        aria-label={t('stock.reasons.purchase')}
                        onClick={() =>
                          setActiveAdjust({
                            variantId: variant.id,
                            name: product.name,
                            reason: 'purchase',
                          })
                        }
                        className="inline-flex items-center justify-center rounded-md border border-border bg-surface min-h-touch min-w-touch text-success"
                      >
                        <PackagePlus className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={t('stock.reasons.damage')}
                        onClick={() =>
                          setActiveAdjust({
                            variantId: variant.id,
                            name: product.name,
                            reason: 'damage',
                          })
                        }
                        className="inline-flex items-center justify-center rounded-md border border-border bg-surface min-h-touch min-w-touch text-danger"
                      >
                        <PackageMinus className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {countMode && (
        <button
          type="button"
          onClick={() => void handleApplyCount()}
          className="inline-flex w-full items-center justify-center rounded-md bg-accent hover:bg-accent-hover min-h-[56px] px-4 text-body font-semibold text-on-accent"
        >
          {t('stock.applyCount')}
        </button>
      )}
    </section>
  );
}
