export const AUTH_EMAIL_DOMAIN = 'shop.local';
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 20;

/**
 * Normalizes a shop owner or staff username:
 * Unicode NFKC -> trim -> lowercase -> keep [a-z0-9._] -> max 20 chars.
 */
export function normalizeUsername(input: string): string {
  return String(input ?? '')
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._]/g, '')
    .slice(0, USERNAME_MAX_LENGTH);
}

export function isValidUsername(username: string): boolean {
  const normalized = normalizeUsername(username);
  return (
    normalized.length >= USERNAME_MIN_LENGTH &&
    normalized.length <= USERNAME_MAX_LENGTH &&
    /^[a-z0-9._]{3,20}$/.test(normalized)
  );
}

/**
 * Single source of truth for synthetic Supabase Auth emails.
 */
export function toAuthEmail(username: string, domain = AUTH_EMAIL_DOMAIN): string {
  const normalized = normalizeUsername(username);
  if (normalized.length < USERNAME_MIN_LENGTH) {
    throw new Error('Username must be 3 to 20 characters');
  }
  return `${normalized}@${domain}`;
}

export interface AuthErrorInput {
  code?: string;
  message?: string;
  status?: number;
  isOffline?: boolean;
  isStaff?: boolean;
}

export interface MappedAuthError {
  key: string;
  detailCode?: string;
}

/**
 * Maps Supabase / Edge Function auth failures to specific human-friendly i18n keys.
 */
export function mapAuthError(input: AuthErrorInput): MappedAuthError {
  const code = input.code ?? '';
  const msg = input.message ?? '';
  const status = input.status;

  if (input.isOffline) {
    return { key: 'auth.errors.offlineFirstLogin' };
  }

  if (code === 'missing_shop_data') {
    return { key: 'auth.errors.missingShopData', detailCode: 'ERR_SHOP_DATA_MISSING' };
  }

  if (status === 423 || code === 'account_locked' || /locked/i.test(msg)) {
    return { key: 'auth.errors.accountLocked' };
  }

  if (status === 429 || code === 'rate_limited' || /too many requests/i.test(msg)) {
    return { key: 'auth.errors.rateLimited' };
  }

  if (
    code === 'username_taken' ||
    /already\s+(been\s+)?registered|already\s+taken/i.test(msg)
  ) {
    return { key: 'auth.errors.usernameTaken' };
  }

  if (
    status === 400 ||
    status === 401 ||
    /invalid\s+login\s+credentials|invalid_grant|invalid\s+shop\s+code|wrong\s+pin/i.test(msg)
  ) {
    return {
      key: input.isStaff ? 'auth.errors.invalidPin' : 'auth.errors.invalidCredentials',
    };
  }

  if (
    (status !== undefined && (status === 0 || status >= 500)) ||
    /fetch|network|timeout|unreachable|failed to send a request/i.test(msg)
  ) {
    return {
      key: 'auth.errors.serverUnreachable',
      detailCode: status ? `HTTP_${status}` : 'ERR_NETWORK',
    };
  }

  return {
    key: 'auth.errors.serverUnreachable',
    detailCode: code || (status ? `HTTP_${status}` : 'ERR_UNKNOWN'),
  };
}

