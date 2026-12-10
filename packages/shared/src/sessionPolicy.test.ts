import { describe, expect, it } from 'vitest';
import {
  ABSOLUTE_SESSION_CAP_DAYS,
  DEFAULT_STAFF_SESSION_DAYS,
  OWNER_SESSION_DAYS,
  computeSlidingExpiryMs,
  getDefaultSessionDays,
  isDeviceSessionValid,
  isTransientAuthError,
} from './sessionPolicy.js';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('sessionPolicy', () => {
  it('uses 15 days for owner and 7/15 days for staff', () => {
    expect(OWNER_SESSION_DAYS).toBe(15);
    expect(DEFAULT_STAFF_SESSION_DAYS).toBe(7);
    expect(getDefaultSessionDays('owner', 7)).toBe(15);
    expect(getDefaultSessionDays('cashier', 7)).toBe(7);
    expect(getDefaultSessionDays('manager', 15)).toBe(15);
  });

  it('extends sliding expiry and enforces 90-day absolute cap', () => {
    const created = Date.UTC(2026, 0, 1);
    const day10 = created + 10 * DAY_MS;
    expect(computeSlidingExpiryMs(day10, 15, created)).toBe(day10 + 15 * DAY_MS);

    const day85 = created + 85 * DAY_MS;
    expect(computeSlidingExpiryMs(day85, 15, created)).toBe(
      created + ABSOLUTE_SESSION_CAP_DAYS * DAY_MS,
    );
  });

  it('detects revoked, expired, and absolute-cap sessions', () => {
    const created = new Date(Date.UTC(2026, 0, 1)).toISOString();
    const exp = new Date(Date.UTC(2026, 0, 16)).toISOString();
    expect(
      isDeviceSessionValid(
        { createdAt: created, expiresAt: exp, revokedAt: null },
        Date.UTC(2026, 0, 5),
      ),
    ).toEqual({ valid: true });
    expect(
      isDeviceSessionValid(
        { createdAt: created, expiresAt: exp, revokedAt: created },
        Date.UTC(2026, 0, 5),
      ),
    ).toEqual({ valid: false, reason: 'revoked' });
    expect(
      isDeviceSessionValid(
        { createdAt: created, expiresAt: exp, revokedAt: null },
        Date.UTC(2026, 0, 17),
      ),
    ).toEqual({ valid: false, reason: 'expired' });
    expect(
      isDeviceSessionValid(
        {
          createdAt: created,
          expiresAt: new Date(Date.UTC(2026, 5, 1)).toISOString(),
          revokedAt: null,
        },
        Date.UTC(2026, 0, 1) + 91 * DAY_MS,
      ),
    ).toEqual({ valid: false, reason: 'absolute_cap' });
  });

  it('treats network/5xx/429 errors as transient and only explicit invalid-token errors as fatal', () => {
    expect(isTransientAuthError({ status: 503, message: 'Service Unavailable' })).toBe(true);
    expect(isTransientAuthError({ message: 'Failed to fetch' })).toBe(true);
    expect(isTransientAuthError({ status: 429, message: 'Too Many Requests' })).toBe(true);
    expect(
      isTransientAuthError({
        status: 400,
        message: 'Invalid Refresh Token: Refresh Token Not Found',
      }),
    ).toBe(false);
    expect(isTransientAuthError({ code: 'refresh_token_not_found' })).toBe(false);
  });
});
