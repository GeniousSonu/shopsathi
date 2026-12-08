import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Barcode, Camera, Check, Plus } from 'lucide-react';
import { hasPermission, rupeesToPaise } from '@tillivo/shared';
import { useAuth } from '../auth/AuthContext';
import { catalogRepo, generateInternalBarcode } from '../../data/repos/catalogRepo';
import { imageRepo } from '../../data/repos/imageRepo';
import type { ProcessedProductImage } from '../../device/imageProcessor';
import { LivePhotoCameraModal } from './LivePhotoCameraModal';
import { ProductThumbnail } from './ProductThumbnail';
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
  const [imageId, setImageId] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [quotaFull, setQuotaFull] = useState(false);
  const [afterSavePrompt, setAfterSavePrompt] = useState(false);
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
  const canEditProducts = hasPermission(membership, 'can_edit_products');

  useEffect(() => {
    if (!session) return;
    void catalogRepo.listCategories(session.activeBusinessId).then(setCategories);
    void imageRepo.getStorageQuotaStatus().then((q) => setQuotaFull(q.full));
  }, [session]);

  const handleCameraCaptured = async (processed: ProcessedProductImage) => {
    if (!session) return;
    const prevId = imageId;
    const saved = await imageRepo.saveProcessedImage({
      orgId: session.orgId,
      businessId: session.activeBusinessId,
      productId: productId ?? null,
      variantId: null,
      userId: session.userId,
      processed,
    });
    setImageId(saved.id);
    if (prevId && prevId !== saved.id) {
      await imageRepo.orphanImageIfUnused(prevId);
    }
    if (afterSavePrompt && productId) {
      await catalogRepo.saveProductAndVariant({
        businessId: session.activeBusinessId,
        userId: session.userId,
        productId,
        categoryId: categoryId || null,
        name,
        brand,
        imageDataUrl,
        imageId: saved.id,
        quickSell,
        sku: '',
        barcode,
        size,
        color,
        mrpPaise: rupeesToPaise(mrp || price || '0'),
        pricePaise: rupeesToPaise(price || '0'),
        minPricePaise: rupeesToPaise(minPrice || '0'),
        costPaise: canViewCost && cost ? rupeesToPaise(cost) : 0,
        reorderLevel: Math.max(0, Number.parseInt(reorderLevel || '5', 10) || 0),
        openingStock: 0,
      });
      navigate('/items');
    }
  };

  const handleRemovePhoto = async () => {
    const prevId = imageId;
    setImageId(null);
    setImageDataUrl(null);
    if (prevId) {
      await imageRepo.orphanImageIfUnused(prevId);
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
        imageId,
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
      } else if (!productId && !imageId && canEditProducts && !quotaFull && !isReadOnly) {
        setProductId(saved.product.id);
        setAfterSavePrompt(true);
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

        {canEditProducts && (
          <div className="rounded-md border border-border bg-surface-2 p-3 flex items-center gap-3">
            <ProductThumbnail
              imageId={imageId}
              legacyUrl={imageDataUrl}
              name={name || t('items.title')}
              size={80}
              variant="main"
            />
            <div className="flex-1 min-w-0 space-y-1.5">
              {quotaFull ? (
                <p className="text-caption text-danger">{t('settings.photoStorageFull')}</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isReadOnly}
                    onClick={() => setCameraOpen(true)}
                    className="inline-flex items-center gap-2 rounded-md border border-border bg-surface px-3 min-h-touch text-label font-medium text-ink disabled:opacity-50"
                  >
                    <Camera className="h-5 w-5 text-ink-2" strokeWidth={1.75} aria-hidden="true" />
                    <span>{imageId || imageDataUrl ? t('items.changePhoto') : t('items.addPhoto')}</span>
                  </button>
                  {(imageId || imageDataUrl) && (
                    <button
                      type="button"
                      disabled={isReadOnly}
                      onClick={() => void handleRemovePhoto()}
                      className="inline-flex items-center rounded-md border border-border bg-surface px-3 min-h-touch text-label text-danger disabled:opacity-50"
                    >
                      {t('items.removePhoto')}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {afterSavePrompt && (
          <div className="rounded-md border border-accent-border bg-accent-soft p-3 flex items-center justify-between gap-2">
            <span className="text-label text-ink">{t('items.addPhotoPrompt')}</span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => navigate('/items')}
                className="rounded-md border border-border bg-surface px-3 min-h-touch text-label text-ink"
              >
                {t('items.skipPhoto')}
              </button>
              <button
                type="button"
                onClick={() => setCameraOpen(true)}
                className="rounded-md bg-accent px-3 min-h-touch text-label font-semibold text-on-accent"
              >
                {t('items.addPhoto')}
              </button>
            </div>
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

      <LivePhotoCameraModal
        open={cameraOpen}
        onCapture={handleCameraCaptured}
        onClose={() => setCameraOpen(false)}
      />
    </section>
  );
}
