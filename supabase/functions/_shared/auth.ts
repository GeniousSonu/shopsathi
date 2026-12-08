export const AUTH_EMAIL_DOMAIN = 'shop.local';
export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 20;

export function normalizeUsername(input: string): string {
  return String(input ?? '')
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._]/g, '')
    .slice(0, USERNAME_MAX_LENGTH);
}

export function toAuthEmail(username: string, domain = AUTH_EMAIL_DOMAIN): string {
  const normalized = normalizeUsername(username);
  if (normalized.length < USERNAME_MIN_LENGTH) {
    throw new Error('Username must be 3 to 20 characters');
  }
  return `${normalized}@${domain}`;
}

