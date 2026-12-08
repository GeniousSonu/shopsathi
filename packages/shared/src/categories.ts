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

const PRELOADED_CATEGORIES: Record<BusinessType, readonly string[]> = {
  shoe: ['Men', 'Women', 'Kids', 'Sandals', 'Sports', 'Slippers'],
  clothing: ['Men', 'Women', 'Kids', 'Ethnic', 'Casual', 'Innerwear'],
  electronics: ['Mobiles', 'Accessories', 'Audio', 'Cables & Chargers', 'Appliances'],
  nursery: ['Indoor', 'Outdoor', 'Seeds', 'Pots', 'Soil', 'Fertilizer'],
  jewellery: ['Earrings', 'Necklaces', 'Bangles', 'Rings', 'Bridal', 'Hair Accessories'],
  cosmetics: ['Skincare', 'Makeup', 'Haircare', 'Fragrance', 'Personal Care'],
  general: ['Popular', 'New Arrivals', 'Accessories', 'Other'],
  other: ['Popular', 'New Arrivals', 'General', 'Other'],
};

export function getPreloadedCategories(type: BusinessType): readonly string[] {
  return PRELOADED_CATEGORIES[type] ?? PRELOADED_CATEGORIES.general;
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
