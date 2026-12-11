export const OWNER_SESSION_DAYS = 15;
export const DEFAULT_STAFF_SESSION_DAYS = 7;
export const ALLOWED_STAFF_SESSION_DAYS = [7, 15] as const;
export const ABSOLUTE_SESSION_CAP_DAYS = 90;
export const PROACTIVE_REFRESH_MARGIN_SEC = 300; // 5 minutes before JWT expiry
export const SESSION_GRACE_PERIOD_SEC = 60; // 1 minute grace for clock skew/transient expiry

const DAY_MS = 24 * 60 * 60 * 1000;

export function getDefaultSessionDays(
  role: 'owner' | 'manager' | 'cashier',
  staffDays = DEFAULT_STAFF_SESSION_DAYS,
): number {
  if (role === 'owner') return OWNER_SESSION_DAYS;
  return staffDays === 15 ? 15 : DEFAULT_STAFF_SESSION_DAYS;
}

export function computeSlidingExpiryMs(
  nowMs: number,
  windowDays: number,
  createdAtMs: number,
): number {
  const sliding = nowMs + windowDays * DAY_MS;
  const absoluteCap = createdAtMs + ABSOLUTE_SESSION_CAP_DAYS * DAY_MS;
  return Math.min(sliding, absoluteCap);
}

export function isDeviceSessionValid(
  session: {
    expiresAt: string;
    createdAt: string;
    revokedAt?: string | null;
  },
  nowMs = Date.now(),
): { valid: boolean; reason?: 'revoked' | 'expired' | 'absolute_cap' } {
  if (session.revokedAt) {
    return { valid: false, reason: 'revoked' };
  }
  const createdMs = new Date(session.createdAt).getTime();
  if (Number.isFinite(createdMs) && nowMs >= createdMs + ABSOLUTE_SESSION_CAP_DAYS * DAY_MS) {
    return { valid: false, reason: 'absolute_cap' };
  }
  const expMs = new Date(session.expiresAt).getTime();
  if (!Number.isFinite(expMs) || nowMs >= expMs + SESSION_GRACE_PERIOD_SEC * 1000) {
    return { valid: false, reason: 'expired' };
  }
  return { valid: true };
}

/**
 * Returns true for network errors, timeouts, and 5xx responses where the session MUST be kept.
 * Returns false ONLY for explicit, confirmed invalid-session responses from Auth.
 */
export function isTransientAuthError(
  err: { status?: number; message?: string; code?: string } | null | undefined,
): boolean {
  if (!err) return true;
  const msg = `${err.code ?? ''} ${err.message ?? ''}`.toLowerCase();
  if (
    /refresh_token_not_found|invalid refresh token|session_not_found|refresh token already used|token has been revoked/.test(
      msg,
    )
  ) {
    return false;
  }
  if (
    typeof err.status === 'number' &&
    err.status >= 400 &&
    err.status < 500 &&
    err.status !== 408 &&
    err.status !== 429
  ) {
    // 400/401/403 from auth token endpoint without network failure
    if (/invalid_grant|invalid refresh/i.test(msg)) return false;
  }
  return true;
}
