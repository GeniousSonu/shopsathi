export const BRAND = Object.freeze({
  name: 'Tillivo',
  slug: 'tillivo',
  shortName: 'Tillivo',
  envPrefix: 'TILLIVO_',
  defaultPublicBaseUrl: 'https://tillivo.pages.dev',
  primaryColor: '#702bc5',
  primarySoftColor: '#f1e8fc',
  themeColor: '#702bc5',
  appStage: 'beta' as 'beta' | 'live',
} as const);

/**
 * Returns the public base URL from env/override, browser origin, or BRAND fallback.
 */
export function getPublicBaseUrl(override?: string | null): string {
  const raw = (override ?? '').trim();
  if (raw) return raw.replace(/\/+$/, '');
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return BRAND.defaultPublicBaseUrl;
}

