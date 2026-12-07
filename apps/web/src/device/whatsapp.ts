import { buildWhatsAppBillText, type ReceiptModel } from '@shopsathi/shared';

export interface ShareBillResult {
  url: string;
  text: string;
  demoBlocked: boolean;
}

export function shareBill(params: {
  model: ReceiptModel;
  customerPhone?: string | null;
  isDemo?: boolean;
}): ShareBillResult {
  const text = buildWhatsAppBillText(params.model);
  const digits = (params.customerPhone ?? '').replace(/\D/g, '');
  const normalized =
    digits.length === 10
      ? `91${digits}`
      : digits.startsWith('91') && digits.length === 12
        ? digits
        : '';

  const url = normalized
    ? `https://wa.me/${normalized}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;

  if (params.isDemo) {
    return { url, text, demoBlocked: true };
  }

  if (typeof window !== 'undefined') {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
  return { url, text, demoBlocked: false };
}
