import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Info, ScanBarcode, Search, X } from 'lucide-react';
import { formatINR, type SearchableVariantDoc } from '@tillivo/shared';
import { searchCatalog } from '../../device/searchClient';
import { categoryRepo, type CategoryWithCount } from '../../data/repos/categoryRepo';
import { ProductThumbnail } from '../items/ProductThumbnail';

interface ProductSearchPickerProps {
  businessId: string;
  canViewCost: boolean;
  onSelectVariant: (doc: SearchableVariantDoc) => void;
  onOpenScanner: () => void;
}

export function ProductSearchPicker({
  businessId,
  canViewCost,
  onSelectVariant,
  onOpenScanner,
}: ProductSearchPickerProps) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [categoryId, setCategoryId] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [categories, setCategories] = useState<CategoryWithCount[]>([]);
  const [results, setResults] = useState<SearchableVariantDoc[]>([]);
  const [infoDoc, setInfoDoc] = useState<SearchableVariantDoc | null>(null);

  useEffect(() => {
    void categoryRepo.listCategories(businessId).then(setCategories);
  }, [businessId]);

  useEffect(() => {
    let cancelled = false;
    void searchCatalog(
      businessId,
      query,
      {
        categoryId: categoryId || undefined,
        inStockOnly,
        limit: query.trim() ? 30 : 12,
      },
      canViewCost,
    ).then((hits) => {
      if (!cancelled) setResults(hits);
    });
    return () => {
      cancelled = true;
    };
  }, [businessId, query, categoryId, inStockOnly, canViewCost]);

  const grouped = useMemo(() => {
    const map = new Map<string, SearchableVariantDoc[]>();
    for (const doc of results) {
      const list = map.get(doc.productId) ?? [];
      list.push(doc);
      map.set(doc.productId, list);
    }
    return Array.from(map.values());
  }, [results]);

  const handlePick = (doc: SearchableVariantDoc) => {
    onSelectVariant(doc);
    setQuery('');
    inputRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && query.trim().length >= 6 && results.length === 1) {
      e.preventDefault();
      handlePick(results[0]!);
    }
  };

  const showDropdown = focused || query.trim().length > 0 || Boolean(categoryId) || inStockOnly;

  return (
    <div className="sticky top-14 md:top-0 z-[5] bg-canvas pt-1 pb-2 space-y-2">
      <div className="relative">
        <Search
          className="pointer-events-none absolute left-3 top-3.5 h-5 w-5 text-ink-3"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <input
          ref={inputRef}
          type="search"
          aria-label={t('search.placeholder')}
          placeholder={t('search.placeholder')}
          value={query}
          onFocus={() => setFocused(true)}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={handleKeyDown}
          className="w-full h-12 rounded-md border border-border bg-surface pl-10 pr-20 text-body text-ink"
        />
        <div className="absolute right-1.5 top-1.5 flex items-center gap-1">
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                inputRef.current?.focus();
              }}
              aria-label={t('common.close')}
              className="inline-flex h-9 w-9 items-center justify-center rounded-sm text-ink-2 hover:bg-surface-2"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
          <button
            type="button"
            onClick={onOpenScanner}
            aria-label={t('items.scan')}
            className="inline-flex h-9 w-9 items-center justify-center rounded-sm text-ink-2 hover:bg-surface-2 hover:text-accent"
          >
            <ScanBarcode className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {showDropdown && (
        <div className="rounded-md border border-border bg-surface p-3 space-y-2 shadow-sheet max-h-[340px] overflow-y-auto">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setInStockOnly((v) => !v)}
                className={`shrink-0 rounded-full border px-3 py-1 text-caption font-medium ${
                  inStockOnly
                    ? 'border-accent-border bg-accent-soft text-accent'
                    : 'border-border bg-surface-2 text-ink-2'
                }`}
              >
                {t('search.inStockOnly')}
              </button>
              <button
                type="button"
                onClick={() => setCategoryId('')}
                className={`shrink-0 rounded-full border px-3 py-1 text-caption font-medium ${
                  categoryId === ''
                    ? 'border-accent-border bg-accent-soft text-accent'
                    : 'border-border bg-surface-2 text-ink-2'
                }`}
              >
                {t('items.allCategories')}
              </button>
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategoryId(cat.id === categoryId ? '' : cat.id)}
                  className={`shrink-0 rounded-full border px-3 py-1 text-caption font-medium ${
                    categoryId === cat.id
                      ? 'border-accent-border bg-accent-soft text-accent'
                      : 'border-border bg-surface-2 text-ink-2'
                  }`}
                >
                  {cat.name}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                setFocused(false);
                setQuery('');
                setCategoryId('');
                setInStockOnly(false);
              }}
              className="text-caption text-ink-2 underline shrink-0 px-1"
            >
              {t('common.close')}
            </button>
          </div>

          {!query.trim() && (
            <p className="text-caption font-semibold uppercase tracking-wide text-ink-2">
              {t('search.quickPicks')}
            </p>
          )}

          {grouped.length === 0 ? (
            <p className="py-3 text-center text-label text-ink-2">{t('search.noResults')}</p>
          ) : (
            <ul className="divide-y divide-border">
              {grouped.map((variants) => {
                const first = variants[0]!;
                return (
                  <li key={first.productId} className="py-2 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (variants.length === 1) handlePick(first);
                        }}
                        className="flex-1 flex items-center gap-2.5 min-w-0 text-left"
                      >
                        <ProductThumbnail
                          imageId={first.imageId}
                          legacyUrl={first.imageDataUrl}
                          name={first.productName}
                          size={40}
                        />
                        <div className="min-w-0">
                          <p className="text-body font-medium text-ink truncate">
                            {first.productName}
                          </p>
                          <p className="text-caption text-ink-2 truncate">
                            {[first.brand, first.color, first.categoryName]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => setInfoDoc(first)}
                        aria-label={t('search.itemInfo')}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border text-ink-2 shrink-0"
                      >
                        <Info className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="flex flex-wrap gap-1.5 pl-12">
                      {variants.map((v) => {
                        const outOfStock = v.onHand <= 0;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => handlePick(v)}
                            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 min-h-[38px] text-caption font-medium tabular-nums ${
                              outOfStock
                                ? 'border-warning/40 bg-warning-soft text-warning'
                                : 'border-border bg-surface-2 hover:border-accent-border text-ink'
                            }`}
                          >
                            <span>{v.size || v.sku}</span>
                            <span className="font-semibold">{formatINR(v.pricePaise)}</span>
                            <span className="text-[11px]">
                              {outOfStock ? t('items.outOfStock') : `(${v.onHand})`}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {infoDoc && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-lg bg-surface p-4 space-y-3 shadow-sheet">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-heading text-ink">{infoDoc.productName}</h3>
                <p className="text-caption text-ink-2">
                  {[infoDoc.brand, infoDoc.categoryName].filter(Boolean).join(' · ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInfoDoc(null)}
                aria-label={t('common.close')}
                className="inline-flex h-9 w-9 items-center justify-center rounded-md border border-border text-ink"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <dl className="grid grid-cols-2 gap-2 text-label">
              <div>
                <dt className="text-caption text-ink-2">SKU</dt>
                <dd className="font-code text-ink">{infoDoc.sku}</dd>
              </div>
              <div>
                <dt className="text-caption text-ink-2">{t('items.barcode')}</dt>
                <dd className="font-code text-ink">{infoDoc.barcode}</dd>
              </div>
              <div>
                <dt className="text-caption text-ink-2">{t('items.price')}</dt>
                <dd className="tabular-nums font-semibold text-ink">
                  {formatINR(infoDoc.pricePaise)}
                </dd>
              </div>
              <div>
                <dt className="text-caption text-ink-2">{t('stock.title')}</dt>
                <dd className="tabular-nums text-ink">{infoDoc.onHand}</dd>
              </div>
            </dl>
          </div>
        </div>
      )}
    </div>
  );
}
