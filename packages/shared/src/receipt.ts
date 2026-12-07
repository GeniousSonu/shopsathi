import { formatINR, type Paise } from './money.js';
import type { SupportedLanguage } from './schemas.js';

export interface ReceiptItem {
  name: string;
  size?: string;
  qty: number;
  mrpPaise: Paise;
  lineTotalPaise: Paise;
}

export interface ReceiptModel {
  businessName: string;
  businessAddress: string;
  businessPhone: string;
  gstin: string | null;
  billNo: string;
  createdAtIso: string;
  items: ReceiptItem[];
  subtotalPaise: Paise;
  discountPaise: Paise;
  coinDiscountPaise: Paise;
  coinsRedeemed: number;
  coinsEarned: number;
  totalPaise: Paise;
  paymentSummary: string;
  footer: string;
  publicUrl: string | null;
  language: SupportedLanguage;
}

const WHATSAPP_LABELS: Record<
  SupportedLanguage,
  { bill: string; total: string; earned: string; link: string; thanks: string }
> = {
  en: {
    bill: 'Bill',
    total: 'Total',
    earned: 'Coins earned',
    link: 'View bill & coins',
    thanks: 'Thank you for shopping with us!',
  },
  hi: {
    bill: 'बिल',
    total: 'कुल',
    earned: 'मिले कॉइन',
    link: 'बिल और कॉइन देखें',
    thanks: 'खरीदारी के लिए धन्यवाद!',
  },
  bn: {
    bill: 'বিল',
    total: 'মোট',
    earned: 'অর্জিত কয়েন',
    link: 'বিল ও কয়েন দেখুন',
    thanks: 'কেনাকাটার জন্য ধন্যবাদ!',
  },
  or: {
    bill: 'ବିଲ୍',
    total: 'ମୋଟ୍',
    earned: 'ମିଳିଥିବା କଏନ୍',
    link: 'ବିଲ୍ ଓ କଏନ୍ ଦେଖନ୍ତୁ',
    thanks: 'କିଣାକିଣି ପାଇଁ ଧନ୍ୟବାଦ!',
  },
};

export function formatReceiptTextLines(model: ReceiptModel): string[] {
  const lines: string[] = [];
  lines.push(model.businessName);
  if (model.businessAddress) lines.push(model.businessAddress);
  if (model.businessPhone) lines.push(model.businessPhone);
  if (model.gstin) lines.push(`GSTIN: ${model.gstin}`);
  lines.push('--------------------------------');
  lines.push(`${model.billNo}`);
  lines.push('--------------------------------');

  for (const item of model.items) {
    const label = item.size ? `${item.name} (${item.size})` : item.name;
    const amt = formatINR(item.lineTotalPaise, { locale: model.language });
    lines.push(`${label} x${item.qty}  ${amt}`);
  }

  lines.push('--------------------------------');
  if (model.discountPaise > 0) {
    lines.push(`Discount: -${formatINR(model.discountPaise, { locale: model.language })}`);
  }
  if (model.coinDiscountPaise > 0) {
    lines.push(
      `Coins (${model.coinsRedeemed}): -${formatINR(model.coinDiscountPaise, { locale: model.language })}`,
    );
  }
  lines.push(`TOTAL: ${formatINR(model.totalPaise, { locale: model.language })}`);
  lines.push(model.paymentSummary);
  if (model.coinsEarned > 0) {
    lines.push(`+${model.coinsEarned} Coins`);
  }
  if (model.footer) {
    lines.push('--------------------------------');
    lines.push(model.footer);
  }
  return lines;
}

export function buildWhatsAppBillText(model: ReceiptModel): string {
  const labels = WHATSAPP_LABELS[model.language] ?? WHATSAPP_LABELS.en;
  const parts: string[] = [
    `*${model.businessName}*`,
    `${labels.bill}: ${model.billNo}`,
    ...model.items.map(
      (i) =>
        `• ${i.name}${i.size ? ` (${i.size})` : ''} x${i.qty} = ${formatINR(i.lineTotalPaise, { locale: model.language })}`,
    ),
    `*${labels.total}: ${formatINR(model.totalPaise, { locale: model.language })}*`,
  ];

  if (model.coinsEarned > 0) {
    parts.push(`${labels.earned}: ${model.coinsEarned}`);
  }
  if (model.publicUrl) {
    parts.push(`${labels.link}: ${model.publicUrl}`);
  }
  parts.push(labels.thanks);
  return parts.join('\n');
}

