import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Copy, Edit3, Package, Plus, Printer, RotateCcw, Trash2 } from 'lucide-react';
import { formatINR, hasPermission, paiseToRupees, rupeesToPaise } from '@tillivo/shared';
import { useAuth } from '../auth/AuthContext';
import { catalogRepo } from '../../data/repos/catalogRepo';
import { categoryRepo, type CategoryWithCount } from '../../data/repos/categoryRepo';
import type { LocalAuditLog, LocalProduct, LocalStockMovement, LocalVariant } from '../../lib/db';
import { ProductThumbnail } from './ProductThumbnail';
import { useAction } from '../../hooks/useAction';
import { ActionButton } from '../../components/ActionButton';

export function ProductDetailPage() {
  const { productId } = useParams<{ productId: string }>();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { session, accessEvaluation } = useAuth();
  const isReadOnly = accessEvaluation.state === 'read_only';

  const membership = session
    ? {
        role: session.role,
        active: true,
        permissions: session.permissions,
        maxDiscountPercent: session.maxDiscountPercent,
      }
    : null;
  const canEdit = !isReadOnly && hasPermission(membership, 'can_edit_products');
  const canViewCost = hasPermission(membership, 'can_view_cost_profit');

  const [detail, setDetail] = useState<{
    product: LocalProduct;
    categoryName: string;
    variants: Array<{ variant: LocalVariant; onHand: number }>;
    movements: LocalStockMovement[];
    priceHistory: LocalAuditLog[];
    unitsSold30d: number;
    lastSoldAt: string | null;
    usedInBills: boolean;
  } | null>(null);
  const [categories, setCategories] = useState<CategoryWithCount[]>([]);
  const [loading, setLoading] = useState(true);

  // Edit product modal state
  const [editProdOpen, setEditProdOpen] = useState(false);
  const [prodName, setProdName] = useState('');
  const [prodBrand, setProdBrand] = useState('');
  const [prodCatId, setProdCatId] = useState('');
  const [prodModelNo, setProdModelNo] = useState('');
  const [prodDesc, setProdDesc] = useState('');
  const [prodQuickSell, setProdQuickSell] = useState(false);
  const [prodDirty, setProdDirty] = useState(false);

  // Edit variant modal state
  const [editVar, setEditVar] = useState<LocalVariant | null>(null);
  const [varSku, setVarSku] = useState('');
  const [varBarcode, setVarBarcode] = useState('');
  const [varSize, setVarSize] = useState('');
  const [varColor, setVarColor] = useState('');
  const [varMrp, setVarMrp] = useState('');
  const [varPrice, setVarPrice] = useState('');
  const [varMinPrice, setVarMinPrice] = useState('');
  const [varCost, setVarCost] = useState('');
  const [varReorder, setVarReorder] = useState('5');

  const load = useCallback(async () => {
    if (!productId || !session) return;
    setLoading(true);
    const [d, cats] = await Promise.all([
      catalogRepo.getProductDetail(productId, canViewCost),
      categoryRepo.listCategories(session.activeBusinessId),
    ]);
    setDetail(d);
    setCategories(cats);
    setLoading(false);
  }, [productId, session, canViewCost]);

  useEffect(() => {
    void load();
  }, [load]);

  const openVariantEditor = (variant: LocalVariant) => {
    setEditVar(variant);
    setVarSku(variant.sku);
    setVarBarcode(variant.barcode);
    setVarSize(variant.attributes.size ?? '');
    setVarColor(variant.attributes.color ?? '');
    setVarMrp(String(paiseToRupees(variant.mrpPaise)));
    setVarPrice(String(paiseToRupees(variant.pricePaise)));
    setVarMinPrice(String(paiseToRupees(variant.minPricePaise)));
    setVarCost(variant.costPaise !== undefined ? String(paiseToRupees(variant.costPaise)) : '');
    setVarReorder(String(variant.reorderLevel));
  };

  // /items/:id?edit=<variantId> (e.g. after scanning an already-saved barcode) opens that
  // size's editor with everything filled in, once.
  const [searchParams] = useSearchParams();
  const arrivedFromScan = Boolean(
    (useLocation().state as { alreadySaved?: boolean } | null)?.alreadySaved,
  );
  const deepLinkDone = useRef(false);
  useEffect(() => {
    const editId = searchParams.get('edit');
    if (!detail || !editId || deepLinkDone.current || !canEdit) return;
    const match = detail.variants.find((v) => v.variant.id === editId);
    if (match) {
      deepLinkDone.current = true;
      openVariantEditor(match.variant);
    }
  }, [detail, searchParams, canEdit]);

  const saveProductAction = useAction(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!detail) return;
      await catalogRepo.updateProductDetails({
        productId: detail.product.id,
        name: prodName,
        brand: prodBrand,
        categoryId: prodCatId || null,
        modelNo: prodModelNo,
        description: prodDesc,
        quickSell: prodQuickSell,
      });
      setProdDirty(false);
      setEditProdOpen(false);
      await load();
    },
    { successMessageKey: 'productDetail.saved' },
  );

  const saveVariantAction = useAction(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!editVar || !session) return;
      await catalogRepo.updateVariantDetails({
        orgId: session.orgId,
        userId: session.userId,
        variantId: editVar.id,
        sku: varSku,
        barcode: varBarcode,
        size: varSize,
        color: varColor,
        mrpPaise: rupeesToPaise(varMrp || '0'),
        pricePaise: rupeesToPaise(varPrice || '0'),
        minPricePaise: rupeesToPaise(varMinPrice || '0'),
        costPaise: canViewCost && varCost.trim() ? rupeesToPaise(varCost) : undefined,
        reorderLevel: Math.max(0, Number.parseInt(varReorder || '0', 10) || 0),
      });
      setEditVar(null);
      await load();
    },
    { successMessageKey: 'productDetail.saved' },
  );

  const restoreAction = useAction(async () => {
    if (!detail) return;
    await catalogRepo.restoreProduct(detail.product.id);
    await load();
  });

  const duplicateAction = useAction(async () => {
    if (!detail) return;
    const newId = await catalogRepo.duplicateProductAsNew(detail.product.id);
    navigate(`/items/${newId}`);
  });

  const deleteAction = useAction(async () => {
    if (!detail) return;
    if (!window.confirm(t('productDetail.confirmDeleteItem', { name: detail.product.name }))) {
      return;
    }
    await catalogRepo.deleteProduct(detail.product.id);
    navigate('/items', {
      replace: true,
      state: { deletedId: detail.product.id, deletedName: detail.product.name },
    });
  });

  if (loading) {
    return (
      <section className="mx-auto max-w-[960px] p-4 text-body text-ink-2">
        {t('app.loading')}
      </section>
    );
  }

  if (!detail) {
    return (
      <section className="mx-auto max-w-[960px] space-y-3 p-4">
        <Link to="/items" className="inline-flex items-center gap-1.5 text-label text-accent">
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>{t('items.title')}</span>
        </Link>
        <p className="text-body text-ink-2">{t('items.errors.notFound')}</p>
      </section>
    );
  }

  const { product, categoryName, variants, movements, priceHistory, unitsSold30d, lastSoldAt } =
    detail;
  const activeError =
    saveProductAction.error ??
    saveVariantAction.error ??
    restoreAction.error ??
    duplicateAction.error ??
    deleteAction.error;

  return (
    <section className="mx-auto max-w-[960px] space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Link
            to="/items"
            className="inline-flex items-center justify-center rounded-md border border-border bg-surface min-h-touch min-w-touch px-3 text-ink shrink-0"
            aria-label={t('onboarding.back')}
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </Link>
          <div className="min-w-0">
            <h1 className="text-title text-ink truncate">{product.name}</h1>
            <p className="text-label text-ink-2 truncate">
              {[product.brand, categoryName, product.modelNo].filter(Boolean).join(' · ')}
            </p>
          </div>
        </div>
        <span
          className={`rounded-full px-2.5 py-0.5 text-caption font-semibold shrink-0 ${
            product.active ? 'bg-success-soft text-success' : 'bg-surface-2 text-ink-2'
          }`}
        >
          {product.active ? t('productDetail.active') : t('productDetail.deleted')}
        </span>
      </div>

      {arrivedFromScan && product.active && (
        <p
          role="status"
          className="rounded-md border border-accent-border bg-accent-soft px-3 py-2.5 text-label text-ink"
        >
          {t('productDetail.alreadySavedNotice')}
        </p>
      )}

      {!product.active && (
        <p
          role="status"
          className="rounded-md border border-border bg-surface-2 px-3 py-2.5 text-label text-ink-2"
        >
          {t('productDetail.deletedBanner')}
        </p>
      )}

      {activeError && (
        <div role="alert" className="rounded-md bg-danger-soft px-3 py-2 text-label text-danger">
          {activeError.message}
        </div>
      )}

      {/* Product Header Card */}
      <div className="rounded-md border border-border bg-surface p-4 flex flex-col sm:flex-row gap-4">
        <ProductThumbnail
          imageId={product.imageId}
          legacyUrl={product.imageDataUrl}
          name={product.name}
          size={80}
          variant="main"
        />
        <div className="flex-1 space-y-2 min-w-0">
          {product.description && <p className="text-body text-ink-2">{product.description}</p>}
          <div className="grid grid-cols-2 gap-3 text-label">
            <div>
              <p className="text-caption text-ink-2">{t('productDetail.sold30d')}</p>
              <p className="text-heading text-ink tabular-nums">{unitsSold30d}</p>
            </div>
            <div>
              <p className="text-caption text-ink-2">{t('productDetail.lastSold')}</p>
              <p className="text-body text-ink">
                {lastSoldAt
                  ? new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' }).format(
                      new Date(lastSoldAt),
                    )
                  : '—'}
              </p>
            </div>
          </div>

          {canEdit && (
            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setProdName(product.name);
                  setProdBrand(product.brand);
                  setProdCatId(product.categoryId ?? '');
                  setProdModelNo(product.modelNo ?? '');
                  setProdDesc(product.description ?? '');
                  setProdQuickSell(product.quickSell);
                  setProdDirty(false);
                  setEditProdOpen(true);
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-2 px-3 min-h-touch text-label font-medium text-ink"
              >
                <Edit3 className="h-4 w-4" aria-hidden="true" />
                <span>{t('productDetail.editProduct')}</span>
              </button>
              <Link
                to={`/items/new?productId=${encodeURIComponent(product.id)}`}
                className="inline-flex items-center gap-1.5 rounded-md bg-accent hover:bg-accent-hover px-3 min-h-touch text-label font-semibold text-on-accent"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{t('productDetail.addVariant')}</span>
              </Link>
              <Link
                to="/labels"
                className="inline-flex items-center gap-1.5 rounded-md border border-border bg-surface-2 px-3 min-h-touch text-label font-medium text-ink"
              >
                <Printer className="h-4 w-4" aria-hidden="true" />
                <span>{t('more.labels')}</span>
              </Link>
              <ActionButton
                variant="secondary"
                pending={duplicateAction.pending}
                onClick={() => void duplicateAction.run()}
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                <span>{t('productDetail.duplicate')}</span>
              </ActionButton>
              {product.active ? (
                <ActionButton
                  variant="danger"
                  pending={deleteAction.pending}
                  onClick={() => void deleteAction.run()}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span>{t('productDetail.deleteItem')}</span>
                </ActionButton>
              ) : (
                <ActionButton
                  variant="secondary"
                  pending={restoreAction.pending}
                  onClick={() => void restoreAction.run()}
                >
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  <span>{t('productDetail.restoreItem')}</span>
                </ActionButton>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Variants Table */}
      <div className="rounded-md border border-border bg-surface p-4 space-y-3">
        <h2 className="text-heading text-ink">{t('productDetail.variantsTitle')}</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-label">
            <thead>
              <tr className="border-b border-border text-caption text-ink-2">
                <th className="py-2 pr-3">
                  {t('items.size')} / {t('items.color')}
                </th>
                <th className="py-2 pr-3">{t('items.barcode')}</th>
                <th className="py-2 pr-3">MRP</th>
                <th className="py-2 pr-3">{t('items.price')}</th>
                {canViewCost && <th className="py-2 pr-3">{t('items.costPrice')}</th>}
                <th className="py-2 pr-3">{t('stock.title')}</th>
                {canEdit && <th className="py-2">{t('common.actions')}</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {variants.map(({ variant, onHand }) => (
                <tr key={variant.id}>
                  <td className="py-2.5 pr-3 font-medium text-ink">
                    {[variant.attributes.size, variant.attributes.color]
                      .filter(Boolean)
                      .join(' · ') || variant.sku}
                  </td>
                  <td className="py-2.5 pr-3 font-code text-caption text-ink-2">
                    {variant.barcode}
                  </td>
                  <td className="py-2.5 pr-3 tabular-nums text-ink-2">
                    {formatINR(variant.mrpPaise)}
                  </td>
                  <td className="py-2.5 pr-3 tabular-nums font-semibold text-ink">
                    {formatINR(variant.pricePaise)}
                  </td>
                  {canViewCost && (
                    <td className="py-2.5 pr-3 tabular-nums text-ink-2">
                      {variant.costPaise !== undefined ? formatINR(variant.costPaise) : '—'}
                    </td>
                  )}
                  <td className="py-2.5 pr-3 tabular-nums font-medium text-ink">{onHand}</td>
                  {canEdit && (
                    <td className="py-2.5">
                      <button
                        type="button"
                        onClick={() => openVariantEditor(variant)}
                        className="inline-flex items-center gap-1 rounded-md border border-border px-2.5 min-h-[36px] text-caption font-medium text-ink"
                      >
                        <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t('productDetail.editVariant')}</span>
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Stock Ledger History */}
      <div className="rounded-md border border-border bg-surface p-4 space-y-2">
        <h2 className="text-heading text-ink flex items-center gap-2">
          <Package className="h-5 w-5 text-ink-2" aria-hidden="true" />
          <span>{t('productDetail.stockHistory')}</span>
        </h2>
        {movements.length === 0 ? (
          <p className="text-label text-ink-2">{t('productDetail.noMovements')}</p>
        ) : (
          <ul className="divide-y divide-border text-label">
            {movements.slice(0, 15).map((m) => (
              <li key={m.id} className="py-2 flex items-center justify-between gap-2">
                <div>
                  <span className="font-medium text-ink">{m.reason}</span>
                  {m.note && <span className="text-ink-2"> · {m.note}</span>}
                  <p className="text-caption text-ink-2">
                    {new Intl.DateTimeFormat(i18n.language, {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    }).format(new Date(m.createdAt))}
                  </p>
                </div>
                <span
                  className={`font-semibold tabular-nums ${
                    m.qtyDelta >= 0 ? 'text-success' : 'text-danger'
                  }`}
                >
                  {m.qtyDelta >= 0 ? `+${m.qtyDelta}` : m.qtyDelta}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Price Change Audit History */}
      {priceHistory.length > 0 && (
        <div className="rounded-md border border-border bg-surface p-4 space-y-2">
          <h2 className="text-heading text-ink">{t('productDetail.priceHistory')}</h2>
          <ul className="divide-y divide-border text-label">
            {priceHistory.map((h) => (
              <li key={h.id} className="py-2 flex items-center justify-between gap-2">
                <span className="text-ink">
                  {formatINR(Number(h.meta.oldPricePaise ?? 0))} →{' '}
                  {formatINR(Number(h.meta.newPricePaise ?? 0))}
                </span>
                <span className="text-caption text-ink-2">
                  {new Intl.DateTimeFormat(i18n.language, { dateStyle: 'short' }).format(
                    new Date(h.createdAt),
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Edit Product Modal */}
      {editProdOpen && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={(e) => void saveProductAction.run(e)}
            className="w-full max-w-md rounded-lg bg-surface p-5 space-y-3 shadow-sheet max-h-[90vh] overflow-y-auto"
          >
            <h2 className="text-heading text-ink">{t('productDetail.editProduct')}</h2>
            <div>
              <label className="block text-label text-ink mb-1">{t('items.name')}</label>
              <input
                type="text"
                required
                value={prodName}
                onChange={(e) => {
                  setProdName(e.target.value);
                  setProdDirty(true);
                }}
                className="w-full h-11 rounded-md border border-border px-3 text-body text-ink"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-label text-ink mb-1">{t('items.brand')}</label>
                <input
                  type="text"
                  value={prodBrand}
                  onChange={(e) => {
                    setProdBrand(e.target.value);
                    setProdDirty(true);
                  }}
                  className="w-full h-11 rounded-md border border-border px-3 text-body text-ink"
                />
              </div>
              <div>
                <label className="block text-label text-ink mb-1">
                  {t('productDetail.modelNo')}
                </label>
                <input
                  type="text"
                  value={prodModelNo}
                  onChange={(e) => {
                    setProdModelNo(e.target.value);
                    setProdDirty(true);
                  }}
                  className="w-full h-11 rounded-md border border-border px-3 text-body text-ink"
                />
              </div>
            </div>
            <div>
              <label className="block text-label text-ink mb-1">{t('items.category')}</label>
              <select
                value={prodCatId}
                onChange={(e) => {
                  setProdCatId(e.target.value);
                  setProdDirty(true);
                }}
                className="w-full h-11 rounded-md border border-border bg-surface px-3 text-body text-ink"
              >
                <option value="">{t('items.noCategory')}</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-label text-ink mb-1">
                {t('productDetail.description')}
              </label>
              <textarea
                rows={2}
                value={prodDesc}
                onChange={(e) => {
                  setProdDesc(e.target.value);
                  setProdDirty(true);
                }}
                className="w-full rounded-md border border-border p-2.5 text-body text-ink"
              />
            </div>
            <label className="flex items-center gap-2 min-h-touch cursor-pointer">
              <input
                type="checkbox"
                checked={prodQuickSell}
                onChange={(e) => {
                  setProdQuickSell(e.target.checked);
                  setProdDirty(true);
                }}
                className="h-5 w-5 accent-accent"
              />
              <span className="text-label text-ink">{t('items.quickSellPin')}</span>
            </label>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  if (!prodDirty || window.confirm(t('productDetail.discardChanges'))) {
                    setEditProdOpen(false);
                  }
                }}
                className="flex-1 rounded-md border border-border min-h-touch text-label text-ink"
              >
                {t('stock.cancel')}
              </button>
              <ActionButton type="submit" pending={saveProductAction.pending} className="flex-1">
                {t('common.save')}
              </ActionButton>
            </div>
          </form>
        </div>
      )}

      {/* Edit Variant Modal */}
      {editVar && (
        <div
          className="fixed inset-0 z-50 bg-ink/40 flex items-end sm:items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-variant-title"
        >
          <form
            onSubmit={(e) => void saveVariantAction.run(e)}
            className="w-full max-w-md rounded-lg bg-surface p-5 space-y-3 shadow-sheet max-h-[90vh] overflow-y-auto"
          >
            <h2 id="edit-variant-title" className="text-heading text-ink">
              {t('productDetail.editVariant')}
            </h2>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="ev-size" className="block text-label text-ink mb-1">
                  {t('items.size')}
                </label>
                <input
                  id="ev-size"
                  type="text"
                  value={varSize}
                  onChange={(e) => setVarSize(e.target.value)}
                  className="w-full h-11 rounded-md border border-border px-3 text-body text-ink"
                />
              </div>
              <div>
                <label htmlFor="ev-color" className="block text-label text-ink mb-1">
                  {t('items.color')}
                </label>
                <input
                  id="ev-color"
                  type="text"
                  value={varColor}
                  onChange={(e) => setVarColor(e.target.value)}
                  className="w-full h-11 rounded-md border border-border px-3 text-body text-ink"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="ev-barcode" className="block text-label text-ink mb-1">
                  {t('items.barcode')}
                </label>
                <input
                  id="ev-barcode"
                  type="text"
                  value={varBarcode}
                  onChange={(e) => setVarBarcode(e.target.value)}
                  className="w-full h-11 rounded-md border border-border px-3 text-body text-ink font-code"
                />
              </div>
              <div>
                <label htmlFor="ev-sku" className="block text-label text-ink mb-1">
                  SKU
                </label>
                <input
                  id="ev-sku"
                  type="text"
                  value={varSku}
                  onChange={(e) => setVarSku(e.target.value)}
                  className="w-full h-11 rounded-md border border-border px-3 text-body text-ink font-code"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label htmlFor="ev-mrp" className="block text-label text-ink mb-1">
                  MRP
                </label>
                <input
                  id="ev-mrp"
                  type="number"
                  inputMode="decimal"
                  value={varMrp}
                  onChange={(e) => setVarMrp(e.target.value)}
                  className="w-full h-11 rounded-md border border-border px-3 text-body text-ink tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="ev-price" className="block text-label text-ink mb-1">
                  {t('items.price')}
                </label>
                <input
                  id="ev-price"
                  type="number"
                  inputMode="decimal"
                  value={varPrice}
                  onChange={(e) => setVarPrice(e.target.value)}
                  className="w-full h-11 rounded-md border border-border px-3 text-body text-ink tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="ev-min-price" className="block text-label text-ink mb-1">
                  {t('items.minPrice')}
                </label>
                <input
                  id="ev-min-price"
                  type="number"
                  inputMode="decimal"
                  value={varMinPrice}
                  onChange={(e) => setVarMinPrice(e.target.value)}
                  className="w-full h-11 rounded-md border border-border px-3 text-body text-ink tabular-nums"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {canViewCost && (
                <div>
                  <label htmlFor="ev-cost" className="block text-label text-ink mb-1">
                    {t('items.costPrice')}
                  </label>
                  <input
                    id="ev-cost"
                    type="number"
                    inputMode="decimal"
                    value={varCost}
                    onChange={(e) => setVarCost(e.target.value)}
                    className="w-full h-11 rounded-md border border-border px-3 text-body text-ink tabular-nums"
                  />
                </div>
              )}
              <div>
                <label htmlFor="ev-reorder" className="block text-label text-ink mb-1">
                  {t('items.reorderLevel')}
                </label>
                <input
                  id="ev-reorder"
                  type="number"
                  inputMode="numeric"
                  value={varReorder}
                  onChange={(e) => setVarReorder(e.target.value)}
                  className="w-full h-11 rounded-md border border-border px-3 text-body text-ink tabular-nums"
                />
              </div>
            </div>
            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditVar(null)}
                className="flex-1 rounded-md border border-border min-h-touch text-label text-ink"
              >
                {t('stock.cancel')}
              </button>
              <ActionButton type="submit" pending={saveVariantAction.pending} className="flex-1">
                {t('common.save')}
              </ActionButton>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
