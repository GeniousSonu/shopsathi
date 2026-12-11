import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ClipboardList, Plus, ScanBarcode, ScanText, Search } from 'lucide-react';
import { formatINR, hasPermission } from '@tillivo/shared';
import { useAuth } from '../auth/AuthContext';
import { catalogRepo, type VariantWithProduct } from '../../data/repos/catalogRepo';
import type { LocalCategory } from '../../lib/db';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { useScannerGun } from '../../device/scannerGun';
import { searchCatalog } from '../../device/searchClient';
import { ProductThumbnail } from './ProductThumbnail';

export function ItemsPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { session } = useAuth();

  const [items, setItems] = useState<VariantWithProduct[]>([]);
  const [categories, setCategories] = useState<LocalCategory[]>([]);
  const [search, setSearch] = useState('');
  const [selectedCat, setSelectedCat] = useState('');
  const [lowStockOnly, setLowStockOnly] = useState(false);
  const [noPhotoOnly, setNoPhotoOnly] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [unknownBarcode, setUnknownBarcode] = useState<string | null>(null);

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
          '',
          selectedCat,
        ),
      ]);
      let filtered = list;
      if (search.trim()) {
        const hits = await searchCatalog(
          session.activeBusinessId,
          search,
          { categoryId: selectedCat || undefined, limit: 200 },
          canViewCost,
        );
        const hitOrder = new Map(hits.map((h, idx) => [h.id, idx]));
        filtered = list
          .filter((item) => hitOrder.has(item.variant.id))
          .sort(
            (a, b) => (hitOrder.get(a.variant.id) ?? 9999) - (hitOrder.get(b.variant.id) ?? 9999),
          );
      }
      if (!cancelled) {
        setCategories(cats);
        setItems(filtered);
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [session, canViewCost, search, selectedCat]);

  const visibleItems = useMemo(() => {
    let list = items;
    if (lowStockOnly) list = list.filter((i) => i.onHand <= i.variant.reorderLevel);
    if (noPhotoOnly) {
      list = list.filter(
        (i) => !(i.variant.imageId ?? i.product.imageId ?? i.product.imageDataUrl),
      );
    }
    return list;
  }, [items, lowStockOnly, noPhotoOnly]);

  const handleScanLookup = async (code: string) => {
    if (!session) return;
    const existing = await catalogRepo.findVariantByBarcode(
      session.activeBusinessId,
      code,
      canViewCost,
    );
    if (existing) {
      setUnknownBarcode(null);
      setSearch(code);
    } else if (canEdit) {
      setUnknownBarcode(code);
    } else {
      setSearch(code);
    }
  };

  useScannerGun({
    enabled: !scannerOpen,
    onScan: (code) => {
      void handleScanLookup(code);
    },
  });

  return (
    <section className="mx-auto max-w-[1280px] space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-title text-ink">{t('items.title')}</h1>
        <div className="flex items-center gap-2">
          <Link
            to="/stock"
            className="hidden sm:inline-flex items-center gap-1.5 rounded-md border border-border bg-surface hover:bg-surface-2 px-3 min-h-touch text-label font-medium text-ink"
          >
            <ClipboardList className="h-4 w-4 text-ink-2" aria-hidden="true" />
            <span>{t('stock.title')}</span>
          </Link>

          {canEdit && (
            <>
              <Link
                to="/categories"
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface hover:bg-surface-2 px-3 min-h-touch text-label font-medium text-ink"
              >
                <span>{t('categories.title')}</span>
              </Link>
              <Link
                to="/items/new"
                className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover px-3.5 min-h-touch text-label font-semibold text-on-accent transition-colors"
              >
                <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                <span>{t('items.add')}</span>
              </Link>
            </>
          )}
        </div>
      </div>

      {/* Full-width search bar with integrated Scan Barcode trigger */}
      {unknownBarcode && canEdit && (
        <div className="rounded-md border border-accent-border bg-accent-soft p-3 flex flex-wrap items-center justify-between gap-2">
          <span className="text-label text-ink">
            {t('labelReader.unknownBarcodeOffer', { code: unknownBarcode })}
          </span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                navigate(`/items/new?barcode=${encodeURIComponent(unknownBarcode)}&scanLabel=1`)
              }
              className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3 min-h-touch text-label font-semibold text-on-accent"
            >
              <ScanText className="h-4 w-4" aria-hidden="true" />
              <span>{t('labelReader.scanLabel')}</span>
            </button>
            <button
              type="button"
              onClick={() => navigate(`/items/new?barcode=${encodeURIComponent(unknownBarcode)}`)}
              className="rounded-md border border-border bg-surface px-3 min-h-touch text-label text-ink"
            >
              {t('labelReader.enterByHand')}
            </button>
          </div>
        </div>
      )}
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-ink-3"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <input
          type="search"
          aria-label={t('items.searchPlaceholder')}
          placeholder={t('items.searchPlaceholder')}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full h-12 rounded-md border border-border bg-surface pl-10 pr-12 text-body text-ink"
        />
        <button
          type="button"
          onClick={() => setScannerOpen(true)}
          aria-label={t('items.scan')}
          title={t('items.scan')}
          className="absolute right-1.5 top-1.5 inline-flex h-9 w-9 items-center justify-center rounded-sm text-ink-2 hover:bg-surface-2 hover:text-accent"
        >
          <ScanBarcode className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      {/* Pill filter chips (visually distinct from 8px action buttons) */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        <button
          type="button"
          onClick={() => {
            setSelectedCat('');
            setLowStockOnly(false);
            setNoPhotoOnly(false);
          }}
          className={`shrink-0 rounded-full border px-3.5 min-h-touch text-label font-medium transition-colors ${
            selectedCat === '' && !lowStockOnly && !noPhotoOnly
              ? 'border-accent-border bg-accent-soft text-accent font-semibold'
              : 'border-border bg-surface text-ink-2 hover:text-ink'
          }`}
        >
          {t('items.allCategories')}
        </button>

        <button
          type="button"
          onClick={() => setLowStockOnly((v) => !v)}
          className={`shrink-0 rounded-full border px-3.5 min-h-touch text-label font-medium transition-colors ${
            lowStockOnly
              ? 'border-warning/30 bg-warning-soft text-warning font-semibold'
              : 'border-border bg-surface text-ink-2 hover:text-ink'
          }`}
        >
          Low stock
        </button>

        <button
          type="button"
          onClick={() => setNoPhotoOnly((v) => !v)}
          className={`shrink-0 rounded-full border px-3.5 min-h-touch text-label font-medium transition-colors ${
            noPhotoOnly
              ? 'border-accent-border bg-accent-soft text-accent font-semibold'
              : 'border-border bg-surface text-ink-2 hover:text-ink'
          }`}
        >
          {t('items.noPhoto')}
        </button>

        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setSelectedCat(cat.id)}
            className={`shrink-0 rounded-full border px-3.5 min-h-touch text-label font-medium transition-colors ${
              selectedCat === cat.id
                ? 'border-accent-border bg-accent-soft text-accent font-semibold'
                : 'border-border bg-surface text-ink-2 hover:text-ink'
            }`}
          >
            {cat.name}
          </button>
        ))}
      </div>

      {visibleItems.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface p-6 md:p-8 text-center space-y-4">
          <div className="space-y-1">
            <p className="text-heading text-ink">
              {search || selectedCat || lowStockOnly
                ? t('items.empty')
                : 'Add your first product to start billing'}
            </p>
            <p className="text-label text-ink-2">
              Scan a product barcode for quick entry or add item details manually.
            </p>
          </div>
          {canEdit && (
            <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover px-4 min-h-touch text-label font-semibold text-on-accent transition-colors"
              >
                <ScanBarcode className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                <span>{t('items.scanToAdd')}</span>
              </button>
              <Link
                to="/items/new"
                className="inline-flex w-full sm:w-auto items-center justify-center gap-2 rounded-md border border-border bg-surface hover:bg-surface-2 px-4 min-h-touch text-label font-medium text-ink"
              >
                <Plus className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
                <span>{t('items.addFirst')}</span>
              </Link>
            </div>
          )}
        </div>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
          {visibleItems.map(({ variant, product, categoryName, onHand }) => {
            const isOut = onHand <= 0;
            const isLow = onHand > 0 && onHand <= variant.reorderLevel;
            return (
              <li
                key={variant.id}
                className="p-3.5 flex items-center justify-between gap-3 min-h-[60px]"
              >
                <Link
                  to={`/items/${product.id}`}
                  className="flex items-center gap-3 min-w-0 flex-1 hover:opacity-90"
                >
                  <ProductThumbnail
                    imageId={variant.imageId ?? product.imageId}
                    legacyUrl={product.imageDataUrl}
                    name={product.name}
                    size={48}
                  />
                  <div className="min-w-0 space-y-0.5">
                    <p className="text-body font-medium text-ink truncate">{product.name}</p>
                    <p className="text-caption text-ink-2 truncate">
                      {[
                        product.brand,
                        variant.attributes.size,
                        variant.attributes.color,
                        categoryName,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                      {variant.barcode && (
                        <span className="font-code text-ink-3"> · {variant.barcode}</span>
                      )}
                    </p>
                  </div>
                </Link>

                <div className="text-right shrink-0 space-y-1">
                  <p className="text-body font-semibold text-ink tabular-nums">
                    {formatINR(variant.pricePaise, { locale: i18n.language })}
                  </p>
                  <span
                    className={`inline-block rounded-full px-2.5 py-0.5 text-caption font-medium tabular-nums ${
                      isOut
                        ? 'bg-danger-soft text-danger'
                        : isLow
                          ? 'bg-warning-soft text-warning'
                          : 'bg-success-soft text-success'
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
