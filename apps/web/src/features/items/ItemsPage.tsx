import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Plus, ScanBarcode, Search } from 'lucide-react';
import { formatINR, hasPermission } from '@shopsathi/shared';
import { useAuth } from '../auth/AuthContext';
import { catalogRepo, type VariantWithProduct } from '../../data/repos/catalogRepo';
import type { LocalCategory } from '../../lib/db';
import { BarcodeScannerModal } from './BarcodeScannerModal';

export function ItemsPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { session } = useAuth();

  const [items, setItems] = useState<VariantWithProduct[]>([]);
  const [categories, setCategories] = useState<LocalCategory[]>([]);
  const [search, setSearch] = useState('');
  const [selectedCat, setSelectedCat] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);

  const membership = session
    ? {
        role: session.role,
        active: true,
        permissions: session.permissions,
        maxDiscountPercent: session.maxDiscountPercent,
      }
    : null;

  const canEdit = hasPermission(membership, 'can_edit_products');
  const canViewCost = hasPermission(membership, 'can_view_cost_profit');

  useEffect(() => {
    if (!session) return;
    let cancelled = false;
    const load = async () => {
      const [cats, list] = await Promise.all([
        catalogRepo.listCategories(session.activeBusinessId),
        catalogRepo.listVariantsWithProducts(
          session.activeBusinessId,
          canViewCost,
          search,
          selectedCat,
        ),
      ]);
      if (!cancelled) {
        setCategories(cats);
        setItems(list);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [session, canViewCost, search, selectedCat]);

  const handleScanLookup = async (code: string) => {
    if (!session) return;
    const existing = await catalogRepo.findVariantByBarcode(
      session.activeBusinessId,
      code,
      canViewCost,
    );
    if (existing) {
      setSearch(code);
    } else if (canEdit) {
      navigate(`/items/new?barcode=${encodeURIComponent(code)}`);
    } else {
      setSearch(code);
    }
  };

  return (
    <section className="mx-auto max-w-[560px] space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-title text-ink">{t('items.title')}</h1>
        <div className="flex items-center gap-2">
          <Link
            to="/stock"
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 min-h-touch text-label text-ink"
          >
            <span>{t('stock.title')}</span>
          </Link>

          <button
            type="button"
            onClick={() => setScannerOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 min-h-touch text-label text-ink"
          >
            <ScanBarcode className="h-5 w-5 text-ink-2" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('items.scan')}</span>
          </button>

          {canEdit && (
            <Link
              to="/items/new"
              className="inline-flex items-center gap-1.5 rounded-md bg-ink px-3 min-h-touch text-label font-semibold text-on-ink"
            >
              <Plus className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              <span>{t('items.add')}</span>
            </Link>
          )}
        </div>
      </div>

      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-3.5 h-5 w-5 text-ink-3"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <input
          type="search"
          aria-label={t('items.searchPlaceholder')}
          placeholder={t('items.searchPlaceholder')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full h-12 rounded-md border border-border bg-surface pl-10 pr-3 text-body text-ink"
        />
      </div>

      {categories.length > 0 && (
        <div className="flex gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCat('')}
            className={`shrink-0 rounded-sm border px-3 h-9 text-label ${
              selectedCat === ''
                ? 'border-accent bg-accent-soft text-accent'
                : 'border-border bg-surface text-ink-2'
            }`}
          >
            {t('items.allCategories')}
          </button>
          {categories.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setSelectedCat(cat.id)}
              className={`shrink-0 rounded-sm border px-3 h-9 text-label ${
                selectedCat === cat.id
                  ? 'border-accent bg-accent-soft text-accent'
                  : 'border-border bg-surface text-ink-2'
              }`}
            >
              {cat.name}
            </button>
          ))}
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-md border border-border bg-surface p-6 text-center space-y-3">
          <p className="text-body text-ink-2">{t('items.empty')}</p>
          {canEdit && (
            <Link
              to="/items/new"
              className="inline-flex items-center justify-center gap-2 rounded-md bg-ink px-4 min-h-touch text-label font-semibold text-on-ink"
            >
              <Plus className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              <span>{t('items.addFirst')}</span>
            </Link>
          )}
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-md border border-border bg-surface">
          {items.map(({ variant, product, categoryName, onHand }) => {
            const isLow = onHand <= variant.reorderLevel;
            return (
              <li
                key={variant.id}
                className="p-3 flex items-center justify-between gap-3 min-h-[56px]"
              >
                <div className="min-w-0">
                  <p className="text-body font-medium text-ink truncate">{product.name}</p>
                  <p className="text-caption text-ink-2 truncate">
                    {[
                      product.brand,
                      variant.attributes.size,
                      variant.attributes.color,
                      categoryName,
                      variant.barcode,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>

                <div className="text-right shrink-0 space-y-0.5">
                  <p className="text-body font-semibold text-ink tabular-nums">
                    {formatINR(variant.pricePaise, { locale: i18n.language })}
                  </p>
                  <span
                    className={`inline-block rounded-sm px-2 py-0.5 text-caption font-medium tabular-nums ${
                      isLow ? 'bg-warning-soft text-warning' : 'bg-surface-2 text-ink-2'
                    }`}
                  >
                    {t('items.stockQty', { qty: onHand })}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <BarcodeScannerModal
        open={scannerOpen}
        onScan={(code) => void handleScanLookup(code)}
        onClose={() => setScannerOpen(false)}
      />
    </section>
  );
}
