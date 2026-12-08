import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import QRCode from 'qrcode';
import { Printer } from 'lucide-react';
import { formatINR, hasPermission } from '@tillivo/shared';
import { useAuth } from '../auth/AuthContext';
import { catalogRepo, type VariantWithProduct } from '../../data/repos/catalogRepo';

interface LabelItem {
  variantId: string;
  name: string;
  size?: string;
  barcode: string;
  pricePaise: number;
  qrDataUrl: string;
}

export function LabelsPage() {
  const { t, i18n } = useTranslation();
  const { session } = useAuth();
  const [labels, setLabels] = useState<LabelItem[]>([]);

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
    let cancelled = false;
    const load = async () => {
      const list: VariantWithProduct[] = await catalogRepo.listVariantsWithProducts(
        session.activeBusinessId,
        canViewCost,
      );
      const generated = await Promise.all(
        list.slice(0, 40).map(async ({ variant, product }) => ({
          variantId: variant.id,
          name: product.name,
          size: variant.attributes.size,
          barcode: variant.barcode,
          pricePaise: variant.pricePaise,
          qrDataUrl: await QRCode.toDataURL(variant.barcode, { width: 120, margin: 1 }),
        })),
      );
      if (!cancelled) setLabels(generated);
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [session, canViewCost]);

  return (
    <section className="mx-auto max-w-[1280px] space-y-4">
      <div className="flex items-center justify-between gap-2 print:hidden">
        <h1 className="text-title text-ink">{t('labels.title')}</h1>
        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-md bg-accent hover:bg-accent-hover px-4 min-h-touch text-label font-semibold text-on-accent"
        >
          <Printer className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          <span>{t('labels.printSheet')}</span>
        </button>
      </div>

      {labels.length === 0 ? (
        <div className="rounded-md border border-border bg-surface p-6 text-center text-body text-ink-2">
          {t('items.empty')}
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {labels.map((lbl) => (
            <div
              key={lbl.variantId}
              className="rounded-md border border-border bg-surface p-3 flex items-center gap-2"
            >
              <img src={lbl.qrDataUrl} alt={lbl.barcode} className="h-16 w-16 shrink-0" />
              <div className="min-w-0">
                <p className="text-label text-ink truncate">{lbl.name}</p>
                {lbl.size && <p className="text-caption text-ink-2">{lbl.size}</p>}
                <p className="text-body font-semibold text-ink tabular-nums">
                  {formatINR(lbl.pricePaise, { locale: i18n.language })}
                </p>
                <p className="text-caption text-ink-3 tabular-nums truncate">{lbl.barcode}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
