import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import {
  Barcode,
  Camera,
  Check,
  Eraser,
  Plus,
  RefreshCw,
  ScanBarcode,
  ScanText,
  Sparkles,
} from 'lucide-react';
import {
  hasPermission,
  parseLabel,
  rupeesToPaise,
  type DominantColorChip,
  type LabelFieldName,
} from '@tillivo/shared';
import { useAuth } from '../auth/AuthContext';
import { catalogRepo, generateInternalBarcode } from '../../data/repos/catalogRepo';
import { imageRepo } from '../../data/repos/imageRepo';
import { vocabRepo } from '../../data/repos/vocabRepo';
import type { ProcessedProductImage } from '../../device/imageProcessor';
import { LivePhotoCameraModal } from './LivePhotoCameraModal';
import { LiveLabelCameraModal, type LabelScanOutput } from './LiveLabelCameraModal';
import { BarcodeScannerModal } from './BarcodeScannerModal';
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
  const [barcodeScannerOpen, setBarcodeScannerOpen] = useState(false);
  const [scannedCodeNotice, setScannedCodeNotice] = useState<string | null>(null);
  const [labelCameraOpen, setLabelCameraOpen] = useState(searchParams.get('scanLabel') === '1');
  const [quotaFull, setQuotaFull] = useState(false);
  const [afterSavePrompt, setAfterSavePrompt] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [dirtyFields, setDirtyFields] = useState<Set<string>>(() =>
    searchParams.get('barcode') ? new Set(['barcode']) : new Set(),
  );
  const [suggestedFields, setSuggestedFields] = useState<
    Partial<Record<LabelFieldName, { value: string; alternatives: string[] }>>
  >({});
  const [dominantColors, setDominantColors] = useState<DominantColorChip[]>([]);
  const [sameModelMode, setSameModelMode] = useState(false);
  const sizeInputRef = useRef<HTMLInputElement | null>(null);

  const labelReaderEnabled =
    typeof window === 'undefined' ||
    localStorage.getItem('tillivo.labelReader.enabled') !== 'false';
  const multiLangOcr =
    typeof window !== 'undefined' &&
    localStorage.getItem('tillivo.labelReader.multiLang') === 'true';

  const markDirty = (field: string) => {
    setDirtyFields((prev) => {
      if (prev.has(field)) return prev;
      const next = new Set(prev);
      next.add(field);
      return next;
    });
  };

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

  const handleLabelResult = async (output: LabelScanOutput) => {
    setLabelCameraOpen(false);
    if (!session) return;
    const learnedVocab = await vocabRepo.listForBusiness(session.activeBusinessId);
    const parsed = parseLabel(output.ocrResult, {
      businessType: 'shoe',
      categories: categories.map((c) => ({ id: c.id, name: c.name })),
      learnedVocab,
      scannedBarcode: barcode || undefined,
    });

    const nextSuggested: Partial<
      Record<LabelFieldName, { value: string; alternatives: string[] }>
    > = { ...suggestedFields };
    let filledCount = 0;

    const applyField = (
      field: LabelFieldName,
      currentVal: string,
      setter: (v: string) => void,
      formatVal: (v: string | number) => string = (v) => String(v),
    ) => {
      const sug = parsed.filled[field];
      if (!sug) return;
      const valStr = formatVal(sug.value);
      const alts = (parsed.alternatives[field] ?? [])
        .map((a) => formatVal(a.value))
        .filter((v) => v !== valStr);
      if (!dirtyFields.has(field) && !currentVal.trim()) {
        setter(valStr);
        nextSuggested[field] = { value: valStr, alternatives: alts };
        filledCount++;
      } else if (alts.length > 0 || valStr !== currentVal.trim()) {
        nextSuggested[field] = {
          value: currentVal.trim() || valStr,
          alternatives: [valStr, ...alts].filter((v, i, arr) => arr.indexOf(v) === i),
        };
      }
    };

    applyField('barcode', barcode, setBarcode);
    applyField('name', name, setName);
    applyField('brand', brand, setBrand);
    applyField('categoryId', categoryId, setCategoryId);
    applyField('size', size, setSize);
    applyField('color', color, setColor);
    applyField('mrpPaise', mrp, setMrp, (v) => String(Math.round(Number(v) / 100)));

    if (parsed.filled.mrpPaise && !dirtyFields.has('price') && !price.trim()) {
      setPrice(String(Math.round(Number(parsed.filled.mrpPaise.value) / 100)));
    }

    setSuggestedFields(nextSuggested);
    if (output.dominantColors.length > 0) {
      setDominantColors(output.dominantColors);
    }

    await vocabRepo.recordLabelTelemetry('label_scan_completed', {
      durationMs: output.durationMs,
      filledCount,
    });
  };

  const handleClearSuggestions = () => {
    const clearIfSuggested = (field: LabelFieldName, setter: (v: string) => void) => {
      if (suggestedFields[field] && !dirtyFields.has(field)) {
        setter('');
        void vocabRepo.recordLabelTelemetry('label_field_result', {
          field,
          outcome: 'cleared',
        });
      }
    };
    clearIfSuggested('barcode', setBarcode);
    clearIfSuggested('name', setName);
    clearIfSuggested('brand', setBrand);
    clearIfSuggested('categoryId', setCategoryId);
    clearIfSuggested('size', setSize);
    clearIfSuggested('color', setColor);
    clearIfSuggested('mrpPaise', setMrp);
    setSuggestedFields({});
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

      for (const [field, sug] of Object.entries(suggestedFields)) {
        if (!sug) continue;
        const outcome = dirtyFields.has(field) ? 'edited' : 'accepted';
        void vocabRepo.recordLabelTelemetry('label_field_result', { field, outcome });
      }
      await vocabRepo.learnFromSave({
        orgId: session.orgId,
        businessId: session.activeBusinessId,
        brand,
        name,
        categoryName: categories.find((c) => c.id === categoryId)?.name,
        color,
      });

      if (addAnotherSize || sameModelMode) {
        setProductId(saved.product.id);
        setBarcode('');
        setSize('');
        setOpeningStock('0');
        setDirtyFields(new Set(['name', 'brand', 'categoryId', 'mrpPaise', 'price']));
        setSuggestedFields({});
        setTimeout(() => sizeInputRef.current?.focus(), 50);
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-title text-ink">{t('items.newTitle')}</h1>
          {canEditProducts && labelReaderEnabled && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isReadOnly}
                onClick={() => setLabelCameraOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-md bg-accent px-3 min-h-touch text-label font-semibold text-on-accent disabled:opacity-50"
              >
                <ScanText className="h-4 w-4" aria-hidden="true" />
                <span>
                  {Object.keys(suggestedFields).length > 0
                    ? t('labelReader.scanAgain')
                    : t('labelReader.scanLabel')}
                </span>
              </button>
              {Object.keys(suggestedFields).length > 0 && (
                <button
                  type="button"
                  onClick={handleClearSuggestions}
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-surface px-2.5 min-h-touch text-caption font-medium text-ink-2"
                >
                  <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{t('labelReader.clearSuggestions')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSameModelMode((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-md border px-2.5 min-h-touch text-caption font-medium ${
                  sameModelMode
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-border bg-surface text-ink-2'
                }`}
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t('labelReader.sameModelMode')}</span>
              </button>
            </div>
          )}
        </div>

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
                    <span>
                      {imageId || imageDataUrl ? t('items.changePhoto') : t('items.addPhoto')}
                    </span>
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

        <div className="space-y-1.5">
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-[160px]">
              <div className="flex items-center justify-between mb-1">
                <label htmlFor="item-barcode" className="block text-label text-ink">
                  {t('items.barcode')}
                </label>
                {suggestedFields.barcode && !dirtyFields.has('barcode') && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent">
                    <Sparkles className="h-3 w-3" /> {t('labelReader.suggested')}
                  </span>
                )}
              </div>
              <input
                id="item-barcode"
                type="text"
                value={barcode}
                onChange={(e) => {
                  markDirty('barcode');
                  setScannedCodeNotice(null);
                  setBarcode(e.target.value);
                }}
                className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink tabular-nums"
              />
            </div>
            <button
              type="button"
              disabled={isReadOnly}
              onClick={() => {
                setCameraOpen(false);
                setLabelCameraOpen(false);
                setBarcodeScannerOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-accent-border bg-accent-soft px-3 min-h-touch text-label font-semibold text-accent disabled:opacity-50"
            >
              <ScanBarcode className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
              <span>{t('items.scan')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                markDirty('barcode');
                setScannedCodeNotice(null);
                setBarcode(generateInternalBarcode());
              }}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface px-3 min-h-touch text-label text-ink"
            >
              <Barcode className="h-5 w-5 text-ink-2" strokeWidth={1.75} aria-hidden="true" />
              <span>{t('items.generateBarcode')}</span>
            </button>
          </div>
          {scannedCodeNotice && (
            <p className="text-caption font-medium text-success" role="status">
              {t('scanner.scannedCode', { code: scannedCodeNotice })}
            </p>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="item-name" className="block text-label text-ink">
              {t('items.name')}
            </label>
            {suggestedFields.name && !dirtyFields.has('name') && (
              <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent">
                <Sparkles className="h-3 w-3" /> {t('labelReader.suggested')}
              </span>
            )}
          </div>
          <input
            id="item-name"
            type="text"
            value={name}
            onChange={(e) => {
              markDirty('name');
              setName(e.target.value);
            }}
            className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
          />
          {suggestedFields.name && suggestedFields.name.alternatives.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {suggestedFields.name.alternatives.map((alt) => (
                <button
                  key={alt}
                  type="button"
                  onClick={() => setName(alt)}
                  className="rounded-full border border-border bg-surface-2 px-2.5 py-0.5 text-caption text-ink hover:border-accent"
                >
                  {alt}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="item-brand" className="block text-label text-ink">
                {t('items.brand')}
              </label>
              {suggestedFields.brand && !dirtyFields.has('brand') && (
                <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent">
                  <Sparkles className="h-3 w-3" /> {t('labelReader.suggested')}
                </span>
              )}
            </div>
            <input
              id="item-brand"
              type="text"
              value={brand}
              onChange={(e) => {
                markDirty('brand');
                setBrand(e.target.value);
              }}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
            {suggestedFields.brand && suggestedFields.brand.alternatives.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {suggestedFields.brand.alternatives.map((alt) => (
                  <button
                    key={alt}
                    type="button"
                    onClick={() => setBrand(alt)}
                    className="rounded-full border border-border bg-surface-2 px-2.5 py-0.5 text-caption text-ink hover:border-accent"
                  >
                    {alt}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="item-category" className="block text-label text-ink">
                {t('items.category')}
              </label>
              {suggestedFields.categoryId && !dirtyFields.has('categoryId') && (
                <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent">
                  <Sparkles className="h-3 w-3" /> {t('labelReader.suggested')}
                </span>
              )}
            </div>
            <div className="flex min-w-0 flex-wrap gap-2">
              <select
                id="item-category"
                value={categoryId}
                onChange={(e) => {
                  markDirty('categoryId');
                  setCategoryId(e.target.value);
                }}
                className="min-w-0 flex-1 h-12 rounded-md border border-border bg-surface px-2 text-body text-ink"
              >
                <option value="">{t('items.noCategory')}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  const name = window.prompt(t('categories.newPlaceholder'));
                  if (!name || !session) return;
                  void catalogRepo
                    .createCategory(session.activeBusinessId, name)
                    .then((created) => {
                      setCategories((prev) => [...prev, created]);
                      markDirty('categoryId');
                      setCategoryId(created.id);
                    })
                    .catch((err) => {
                      setError(t(err instanceof Error ? err.message : 'errors.actionFailed'));
                    });
                }}
                className="inline-flex items-center justify-center gap-1 rounded-md border border-border bg-surface-2 px-3 min-h-touch text-label font-medium text-ink shrink-0"
              >
                <span>+ {t('categories.add')}</span>
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="item-size" className="block text-label text-ink">
                {t('items.size')}
              </label>
              {suggestedFields.size && !dirtyFields.has('size') && (
                <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent">
                  <Sparkles className="h-3 w-3" /> {t('labelReader.suggested')}
                </span>
              )}
            </div>
            <input
              ref={sizeInputRef}
              id="item-size"
              type="text"
              value={size}
              onChange={(e) => {
                markDirty('size');
                setSize(e.target.value);
              }}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
            {suggestedFields.size && suggestedFields.size.alternatives.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {suggestedFields.size.alternatives.map((alt) => (
                  <button
                    key={alt}
                    type="button"
                    onClick={() => setSize(alt)}
                    className="rounded-full border border-border bg-surface-2 px-2.5 py-0.5 text-caption text-ink hover:border-accent"
                  >
                    {alt}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="item-color" className="block text-label text-ink">
                {t('items.color')}
              </label>
              {suggestedFields.color && !dirtyFields.has('color') && (
                <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent">
                  <Sparkles className="h-3 w-3" /> {t('labelReader.suggested')}
                </span>
              )}
            </div>
            <input
              id="item-color"
              type="text"
              value={color}
              onChange={(e) => {
                markDirty('color');
                setColor(e.target.value);
              }}
              className="w-full h-12 rounded-md border border-border bg-surface px-3 text-body text-ink"
            />
            {dominantColors.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {dominantColors.map((dc) => (
                  <button
                    key={dc.color}
                    type="button"
                    onClick={() => setColor(dc.color)}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-2 px-2 py-0.5 text-caption text-ink hover:border-accent"
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full border border-black/15"
                      style={{ backgroundColor: dc.hex }}
                    />
                    <span>{dc.color}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between mb-1">
              <label htmlFor="item-mrp" className="block text-label text-ink">
                {t('items.mrp')}
              </label>
              {suggestedFields.mrpPaise && !dirtyFields.has('mrpPaise') && (
                <span className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent">
                  <Sparkles className="h-3 w-3" /> {t('labelReader.suggested')}
                </span>
              )}
            </div>
            <input
              id="item-mrp"
              type="text"
              inputMode="decimal"
              value={mrp}
              onChange={(e) => {
                markDirty('mrpPaise');
                setMrp(e.target.value);
              }}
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
              onChange={(e) => {
                markDirty('price');
                setPrice(e.target.value);
              }}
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

      <LiveLabelCameraModal
        open={labelCameraOpen}
        ocrLang={multiLangOcr ? 'eng+hin+ben+ori' : 'eng'}
        onResult={(out) => void handleLabelResult(out)}
        onClose={() => setLabelCameraOpen(false)}
      />

      <BarcodeScannerModal
        open={barcodeScannerOpen}
        allowContinuous
        onScan={(code) => {
          markDirty('barcode');
          setBarcode(code);
          setScannedCodeNotice(code);
          return { status: 'captured', code };
        }}
        onClose={() => setBarcodeScannerOpen(false)}
      />
    </section>
  );
}
