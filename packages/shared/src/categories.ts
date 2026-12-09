import type { SupportedLanguage } from './schemas.js';

export const BUSINESS_TYPES = [
  'shoe',
  'clothing',
  'electronics',
  'nursery',
  'jewellery',
  'cosmetics',
  'general',
  'other',
] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

export const MAX_CATEGORY_NAME_LENGTH = 40;
export const MAX_CATEGORIES_PER_BUSINESS = 200;

/**
 * Normalizes a category name for uniqueness checks (trim, Unicode NFKC, case-fold).
 */
export function normalizeCategoryName(name: string): string {
  return name.trim().normalize('NFKC').toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Starter seed data ONLY. Written as normal rows once at onboarding / business creation;
 * the shop owns and can edit, reorder, or delete every category afterwards.
 */
const STARTER_CATEGORY_SEEDS: Record<BusinessType, Record<SupportedLanguage, readonly string[]>> = {
  shoe: {
    en: ['Men', 'Women', 'Kids', 'Sandals', 'Sports', 'Slippers'],
    hi: ['पुरुष', 'महिला', 'बच्चे', 'सैंडल', 'स्पोर्ट्स', 'चप्पल'],
    bn: ['পুরুষ', 'মহিলা', 'শিশু', 'স্যান্ডেল', 'স্পোর্টস', 'চটি'],
    or: ['ପୁରୁଷ', 'ମହିଳା', 'ପିଲା', 'ସ୍ୟାଣ୍ଡେଲ୍', 'ସ୍ପୋର୍ଟସ୍', 'ଚପଲ'],
  },
  clothing: {
    en: ['Men', 'Women', 'Kids', 'Ethnic', 'Casual', 'Innerwear'],
    hi: ['पुरुष', 'महिला', 'बच्चे', 'एथनिक', 'कैज़ुअल', 'इनरवेयर'],
    bn: ['পুরুষ', 'মহিলা', 'শিশু', 'এথনিক', 'ক্যাজুয়াল', 'ইনারওয়্যার'],
    or: ['ପୁରୁଷ', 'ମହିଳା', 'ପିଲା', 'ଏଥନିକ୍', 'କ୍ୟାଜୁଆଲ୍', 'ଇନରୱେୟାର୍'],
  },
  electronics: {
    en: ['Mobiles', 'Accessories', 'Audio', 'Cables & Chargers', 'Appliances'],
    hi: ['मोबाइल', 'एक्सेसरीज़', 'ऑडियो', 'केबल और चार्जर', 'उपकरण'],
    bn: ['মোবাইল', 'অ্যাক্সেসরিজ', 'অডিও', 'কেবল ও চার্জার', 'যন্ত্রপাতি'],
    or: ['ମୋବାଇଲ୍', 'ଆକ୍ସେସୋରିଜ୍', 'ଅଡିଓ', 'କେବଲ୍ ଓ ଚାର୍ଜର୍', 'ଉପକରଣ'],
  },
  nursery: {
    en: ['Indoor', 'Outdoor', 'Seeds', 'Pots', 'Soil', 'Fertilizer'],
    hi: ['इनडोर', 'आउटडोर', 'बीज', 'गमले', 'मिट्टी', 'खाद'],
    bn: ['ইনডোর', 'আউটডোর', 'বীজ', 'টব', 'মাটি', 'সার'],
    or: ['ଇନଡୋର୍', 'ଆଉଟଡୋର୍', 'ମଞ୍ଜି', 'କୁଣ୍ଡ', 'ମାଟି', 'ସାର'],
  },
  jewellery: {
    en: ['Earrings', 'Necklaces', 'Bangles', 'Rings', 'Bridal', 'Hair Accessories'],
    hi: ['झुमके', 'हार', 'चूड़ियाँ', 'अंगूठी', 'ब्राइडल', 'हेयर एक्सेसरीज़'],
    bn: ['কানের দুল', 'নেকলেস', 'চুড়ি', 'আংটি', 'ব্রাইডাল', 'হেয়ার অ্যাক্সেসরিজ'],
    or: ['କାନଫୁଲ', 'ହାର', 'ଚୁଡ଼ି', 'ମୁଦି', 'ବ୍ରାଇଡାଲ୍', 'ହେୟାର୍ ଆକ୍ସେସୋରିଜ୍'],
  },
  cosmetics: {
    en: ['Skincare', 'Makeup', 'Haircare', 'Fragrance', 'Personal Care'],
    hi: ['स्किनकेयर', 'मेकअप', 'हेयरकेयर', 'परफ्यूम', 'पर्सनल केयर'],
    bn: ['স্কিনকেয়ার', 'মেকআপ', 'হেয়ারকেয়ার', 'সুগন্ধি', 'পার্সোনাল কেয়ার'],
    or: ['ସ୍କିନକେୟାର୍', 'ମେକଅପ୍', 'ହେୟାରକେୟାର୍', 'ଅତର', 'ପର୍ସନାଲ୍ କେୟାର୍'],
  },
  general: {
    en: ['Popular', 'New Arrivals', 'Accessories', 'Other'],
    hi: ['लोकप्रिय', 'नया स्टॉक', 'एक्सेसरीज़', 'अन्य'],
    bn: ['জনপ্রিয়', 'নতুন স্টক', 'অ্যাক্সেসরিজ', 'অন্যান্য'],
    or: ['ଲୋକପ୍ରିୟ', 'ନୂଆ ଷ୍ଟକ୍', 'ଆକ୍ସେସୋରିଜ୍', 'ଅନ୍ୟାନ୍ୟ'],
  },
  other: {
    en: ['Popular', 'New Arrivals', 'General', 'Other'],
    hi: ['लोकप्रिय', 'नया स्टॉक', 'सामान्य', 'अन्य'],
    bn: ['জনপ্রিয়', 'নতুন স্টক', 'সাধারণ', 'অন্যান্য'],
    or: ['ଲୋକପ୍ରିୟ', 'ନୂଆ ଷ୍ଟକ୍', 'ସାଧାରଣ', 'ଅନ୍ୟାନ୍ୟ'],
  },
};

export function getPreloadedCategories(
  type: BusinessType,
  language: SupportedLanguage = 'en',
): readonly string[] {
  const byType = STARTER_CATEGORY_SEEDS[type] ?? STARTER_CATEGORY_SEEDS.general;
  return byType[language] ?? byType.en ?? [];
}

/**
 * Generates a short uppercase shop code from a business name (e.g. "Bazaar Shoes" -> "BAZ1").
 */
export function generateShopCode(businessName: string, suffix = ''): string {
  const letters = businessName
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 3)
    .padEnd(3, 'S');
  return `${letters}${suffix}`;
}
