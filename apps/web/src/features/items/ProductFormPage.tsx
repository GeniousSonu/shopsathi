import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Barcode, Camera, Check, Plus } from 'lucide-react';
import { hasPermission, rupeesToPaise } from '@tillivo/shared';
import { useAuth } from '../auth/AuthContext';
import { catalogRepo, generateInternalBarcode } from '../../data/repos/catalogRepo';
import { compressProductImage } from '../../device/imageCompress';
import type { LocalCategory } from '../../lib/db';

export function ProductFormPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { session, accessEvaluation } = useAuth();
  const isReadOnly = accessEvaluation.state === 'read_only';

  const [categories, setCategories] = useState<LocalCategory[]>([]);
  const [productId, setProductId] = useState<string | undefined>(undefined);

  const [barcode, setBarcode] = useState(searchParams.get('barcode') ?? '');
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [size, setSize] = useState('');
  const [color, setColor] = useState('');
  const [mrp, setMrp] = useState('');
  const [price, setPrice] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [cost, setCost] = useState('');
  const [openingStock, setOpeningStock] = useState('0');
  const [reorderLevel, setReorderLevel] = useState('5');
  const [quickSell, setQuickSell] = useState(false);
  const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const membership = session
    ? {
        role: session.role,
        active: true,
        permissions: session.permissions,
        maxDiscountPercent: session.maxDiscountPercent,
      }
    : null;
  const canViewCost = hasPermission(membership, 'can_view_cost_profit');

  useEffect(() => {
    if (!session) return;
    void catalogRepo.listCategories(session.activeBusinessId).then(setCategories);
  }, [session]);

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressProductImage(file);
      setImageDataUrl(compressed);
    } catch {
      setError(t('items.errors.imageFailed'));
    }
  };

  const handleSave = async (addAnotherSize: boolean) => {
    if (!session) return;
    if (isReadOnly) {
      setError(t('access.readOnlyActionBlocked'));
      return;
    }
    setError(null);
    if (!name.trim()) {
      setError(t('auth.errors.required'));
      return;
    }

    let pricePaise = 0;
    let mrpPaise = 0;
    let minPricePaise = 0;
    let costPaise = 0;
    try {
      pricePaise = rupeesToPaise(price || '0');
      mrpPaise = rupeesToPaise(mrp || price || '0');
      minPricePaise = rupeesToPaise(minPrice || '0');
      costPaise = canViewCost && cost ? rupeesToPaise(cost) : 0;
    } catch {
      setError(t('items.errors.invalidAmount'));
      return;
    }

    setSaving(true);
    try {
      const saved = await catalogRepo.saveProductAndVariant({
        businessId: session.activeBusinessId,
        userId: session.userId,
        productId,
        categoryId: categoryId || null,
        name,
        brand,
        imageDataUrl,
        quickSell,
        sku: '',
        barcode,
        size,
        color,
        mrpPaise,
        pricePaise,
        minPricePaise,
        costPaise,
        reorderLevel: Math.max(0, Number.parseInt(reorderLevel || '5', 10) || 0),
        openingStock: Number.parseInt(openingStock || '0', 10) || 0,
      });

      if (addAnotherSize) {
        setProductId(saved.product.id);
        setBarcode('');
        setSize('');
        setOpeningStock('0');
      } else {
        navigate('/items');
      }
    } catch (err) {
      const key = err instanceof Error ? err.message : 'items.errors.saveFailed';
      setError(t(key));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="mx-auto max-w-[900px] space-y-4">
      <div className="rounded-md border border-border bg-surface p-4 space-y-3">
        <h1 className="text-title text-ink">{t('items.newTitle')}</h1>

        {error && (
          <div role="alert" className="rounded-sm bg-danger-soft px-3 py-2 text-label text-danger">
            {error}
          </div>
        )}

        <div className="flex items-end gap-2">
          <div className="flex-1">
            <label htmlFor="item-barcode" className="block text-label text-ink mb-1">
              {t('items.barcode')}
            </label>
            <input
              id="item-barcode"
              type="text"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink tabular-nums"
            />
          </div>
          <button
            type="button"
            onClick={() => setBarcode(generateInternalBarcode())}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 min-h-touch text-label text-ink"
          >
            <Barcode className="h-5 w-5 text-ink-2" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('items.generateBarcode')}</span>
          </button>
        </div>

        <div>
          <label htmlFor="item-name" className="block text-label text-ink mb-1">
            {t('items.name')}
          </label>
          <input
            id="item-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="item-brand" className="block text-label text-ink mb-1">
              {t('items.brand')}
            </label>
            <input
              id="item-brand"
              type="text"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
          </div>

          <div>
            <label htmlFor="item-category" className="block text-label text-ink mb-1">
              {t('items.category')}
            </label>
            <select
              id="item-category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            >
              <option value="">{t('items.noCategory')}</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="item-size" className="block text-label text-ink mb-1">
              {t('items.size')}
            </label>
            <input
              id="item-size"
              type="text"
              value={size}
              onChange={(e) => setSize(e.target.value)}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
          </div>
          <div>
            <label htmlFor="item-color" className="block text-label text-ink mb-1">
              {t('items.color')}
            </label>
            <input
              id="item-color"
              type="text"
              value={color}
              onChange={(e) => setColor(e.target.value)}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="item-mrp" className="block text-label text-ink mb-1">
              {t('items.mrp')}
            </label>
            <input
              id="item-mrp"
              type="text"
              inputMode="decimal"
              value={mrp}
              onChange={(e) => setMrp(e.target.value)}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-right text-body text-ink tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="item-price" className="block text-label text-ink mb-1">
              {t('items.sellingPrice')}
            </label>
            <input
              id="item-price"
              type="text"
              inputMode="decimal"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-right text-body text-ink tabular-nums"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="item-min-price" className="block text-label text-ink mb-1">
              {t('items.minPrice')}
            </label>
            <input
              id="item-min-price"
              type="text"
              inputMode="decimal"
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-right text-body text-ink tabular-nums"
            />
          </div>
          {canViewCost && (
            <div>
              <label htmlFor="item-cost" className="block text-label text-ink mb-1">
                {t('items.costPrice')}
              </label>
              <input
                id="item-cost"
                type="text"
                inputMode="decimal"
                value={cost}
                onChange={(e) => setCost(e.target.value)}
                className="w-full h-12 rounded-md border border-border bg-surface px-3 text-right text-body text-ink tabular-nums"
              />
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="item-opening-stock" className="block text-label text-ink mb-1">
              {t('items.openingStock')}
            </label>
            <input
              id="item-opening-stock"
              type="number"
              inputMode="numeric"
              value={openingStock}
              onChange={(e) => setOpeningStock(e.target.value)}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-right text-body text-ink tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="item-reorder" className="block text-label text-ink mb-1">
              {t('items.reorderLevel')}
            </label>
            <input
              id="item-reorder"
              type="number"
              inputMode="numeric"
              value={reorderLevel}
              onChange={(e) => setReorderLevel(e.target.value)}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-right text-body text-ink tabular-nums"
            />
          </div>
        </div>

        <label className="flex items-center gap-3 min-h-touch cursor-pointer">
          <input
            type="checkbox"
            checked={quickSell}
            onChange={(e) => setQuickSell(e.target.checked)}
            className="h-5 w-5 accent-accent"
          />
          <span className="text-label text-ink">{t('items.quickSellPin')}</span>
        </label>

        <div>
          <label className="inline-flex items-center gap-2 rounded-md border border-border bg-surface px-3 min-h-touch text-label text-ink cursor-pointer">
            <Camera className="h-5 w-5 text-ink-2" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('items.addPhoto')}</span>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => void handlePhotoChange(e)}
              className="sr-only"
            />
          </label>
          {imageDataUrl && (
            <img
              src={imageDataUrl}
              alt={name || t('items.title')}
              className="mt-2 h-20 w-20 rounded-md object-cover border border-border"
            />
          )}
        </div>

        <div className="flex flex-col gap-2 pt-2">
          <button
            type="button"
            disabled={saving || isReadOnly}
            onClick={() => void handleSave(false)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-accent hover:bg-accent-hover disabled:opacity-50 min-h-[56px] px-4 text-body font-semibold text-on-accent"
          >
            <Check className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('items.save')}</span>
          </button>

          <button
            type="button"
            disabled={saving || isReadOnly}
            onClick={() => void handleSave(true)}
            className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-border bg-surface disabled:opacity-50 min-h-touch px-4 text-body font-medium text-ink"
          >
            <Plus className="h-5 w-5 text-ink-2" strokeWidth={1.75} aria-hidden="true" />
            <span>{t('items.saveAndAddSize')}</span>
          </button>
        </div>
      </div>
    </section>
  );
}
