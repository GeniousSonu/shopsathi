import { describe, expect, it } from 'vitest';
import {
  CAMPAIGN_DAILY_CAP,
  OTP_MAX_ATTEMPTS,
  OTP_TTL_MS,
  WA_TEMPLATES,
  canResendOtp,
  canSendJob,
  checkOtpRateLimits,
  constantTimeEqual,
  effectiveDailyCap,
  evaluateOtpVerification,
  generateNumericOtp,
  isGatewayOnline,
  isOptOutMessage,
  maskPhone,
  nextCircuitBreakerState,
  nextRetryDelayMs,
  normalizeIndianPhone,
  reconnectBackoffMs,
  renderWaTemplate,
  toWaDigits,
  type WaTemplateKey,
} from '../index.js';

describe('phone normalization and masking', () => {
  it('normalizes valid Indian mobile formats to +91XXXXXXXXXX', () => {
    expect(normalizeIndianPhone('9876543210')).toBe('+919876543210');
    expect(normalizeIndianPhone('09876543210')).toBe('+919876543210');
    expect(normalizeIndianPhone('+91 98765 43210')).toBe('+919876543210');
    expect(normalizeIndianPhone('91-9876543210')).toBe('+919876543210');
  });

  it('rejects invalid numbers and non-6-9 starting digits', () => {
    expect(normalizeIndianPhone('1234567890')).toBeNull();
    expect(normalizeIndianPhone('5876543210')).toBeNull();
    expect(normalizeIndianPhone('98765')).toBeNull();
    expect(normalizeIndianPhone('')).toBeNull();
  });

  it('masks phones without exposing middle digits and extracts digits', () => {
    expect(maskPhone('+919876543210')).toBe('+91XXXXXX3210');
    expect(maskPhone('9876543210')).toBe('+91XXXXXX3210');
    expect(toWaDigits('+919876543210')).toBe('919876543210');
  });
});

describe('OTP rules', () => {
  it('generates 6-digit numeric OTPs', () => {
    for (let i = 0; i < 20; i++) {
      const otp = generateNumericOtp();
      expect(otp).toMatch(/^\d{6}$/);
    }
  });

  it('compares hashes in constant time', () => {
    expect(constantTimeEqual('abcdef', 'abcdef')).toBe(true);
    expect(constantTimeEqual('abcdef', 'abcdeg')).toBe(false);
    expect(constantTimeEqual('abc', 'abcd')).toBe(false);
  });

  it('enforces 60s resend cooldown', () => {
    const t0 = 1_000_000;
    expect(canResendOtp(t0, t0 + 10_000)).toEqual({ allowed: false, waitSeconds: 50 });
    expect(canResendOtp(t0, t0 + 60_000)).toEqual({ allowed: true, waitSeconds: 0 });
  });

  it('evaluates verification: success, wrong x3 lock, expiry, consumed', () => {
    const now = 1_000_000;
    expect(
      evaluateOtpVerification({
        expectedHash: 'h1',
        candidateHash: 'h1',
        expiresAtMs: now + OTP_TTL_MS,
        attempts: 0,
        consumedAtMs: null,
        nowMs: now,
      }),
    ).toEqual({ ok: true, nextAttempts: 0 });

    const bad1 = evaluateOtpVerification({
      expectedHash: 'h1',
      candidateHash: 'bad',
      expiresAtMs: now + OTP_TTL_MS,
      attempts: 0,
      consumedAtMs: null,
      nowMs: now,
    });
    expect(bad1).toEqual({ ok: false, reason: 'invalid', nextAttempts: 1 });

    const bad3 = evaluateOtpVerification({
      expectedHash: 'h1',
      candidateHash: 'bad',
      expiresAtMs: now + OTP_TTL_MS,
      attempts: OTP_MAX_ATTEMPTS - 1,
      consumedAtMs: null,
      nowMs: now,
    });
    expect(bad3).toEqual({ ok: false, reason: 'locked', nextAttempts: 3 });

    expect(
      evaluateOtpVerification({
        expectedHash: 'h1',
        candidateHash: 'h1',
        expiresAtMs: now - 1,
        attempts: 0,
        consumedAtMs: null,
        nowMs: now,
      }).reason,
    ).toBe('expired');

    expect(
      evaluateOtpVerification({
        expectedHash: 'h1',
        candidateHash: 'h1',
        expiresAtMs: now + OTP_TTL_MS,
        attempts: 0,
        consumedAtMs: now - 10,
        nowMs: now,
      }).reason,
    ).toBe('consumed');
  });

  it('enforces phone (3/hr) and org (10/hr) OTP rate limits', () => {
    expect(checkOtpRateLimits({ phoneCountLastHour: 2, orgCountLastHour: 9 }).allowed).toBe(true);
    expect(checkOtpRateLimits({ phoneCountLastHour: 3, orgCountLastHour: 5 })).toEqual({
      allowed: false,
      reason: 'phone_rate_limit',
    });
    expect(checkOtpRateLimits({ phoneCountLastHour: 1, orgCountLastHour: 10 })).toEqual({
      allowed: false,
      reason: 'org_rate_limit',
    });
  });
});

describe('WhatsApp safety, caps, circuit breaker, and opt-outs', () => {
  it('applies 7-day warm-up cap of 50/day', () => {
    const now = 10_000_000_000;
    expect(effectiveDailyCap(now - 2 * 86_400_000, 300, now)).toBe(50);
    expect(effectiveDailyCap(now - 8 * 86_400_000, 300, now)).toBe(300);
  });

  it('enforces kill switch, consent, opt-out, and OTP hourly bypass', () => {
    expect(
      canSendJob({
        kind: 'bill',
        sessionStatus: 'connected',
        killSwitch: true,
        optedOut: false,
        hasConsent: true,
        sentLastHour: 0,
        sentToday: 0,
        campaignsToday: 0,
        hourlyCap: 60,
        effectiveDailyCap: 300,
      }).reason,
    ).toBe('kill_switch');

    // OTP bypasses hourly cap and opt-out
    expect(
      canSendJob({
        kind: 'otp',
        sessionStatus: 'connected',
        killSwitch: false,
        optedOut: true,
        hasConsent: false,
        sentLastHour: 99,
        sentToday: 10,
        campaignsToday: 0,
        hourlyCap: 60,
        effectiveDailyCap: 300,
      }).allowed,
    ).toBe(true);

    // OTP does NOT bypass daily cap
    expect(
      canSendJob({
        kind: 'otp',
        sessionStatus: 'connected',
        killSwitch: false,
        optedOut: false,
        hasConsent: true,
        sentLastHour: 0,
        sentToday: 300,
        campaignsToday: 0,
        hourlyCap: 60,
        effectiveDailyCap: 300,
      }).reason,
    ).toBe('daily_cap_reached');

    // Campaign requires marketingEnabled and respects 50/day
    expect(
      canSendJob({
        kind: 'campaign',
        sessionStatus: 'connected',
        killSwitch: false,
        optedOut: false,
        hasConsent: true,
        marketingEnabled: true,
        sentLastHour: 0,
        sentToday: 60,
        campaignsToday: CAMPAIGN_DAILY_CAP,
        hourlyCap: 60,
        effectiveDailyCap: 300,
      }).reason,
    ).toBe('campaign_daily_cap_reached');
  });

  it('computes backoff, circuit breaker, heartbeat, and opt-out keywords', () => {
    expect(nextRetryDelayMs(1)).toBe(30_000);
    expect(nextRetryDelayMs(2)).toBe(120_000);
    expect(reconnectBackoffMs(0)).toBe(1000);
    expect(reconnectBackoffMs(20)).toBe(300_000);

    expect(nextCircuitBreakerState(4, false)).toEqual({
      consecutiveFailures: 5,
      shouldPause: true,
    });
    expect(nextCircuitBreakerState(4, true)).toEqual({
      consecutiveFailures: 0,
      shouldPause: false,
    });

    const now = 1_000_000;
    expect(isGatewayOnline(new Date(now - 30_000).toISOString(), now)).toBe(true);
    expect(isGatewayOnline(new Date(now - 180_000).toISOString(), now)).toBe(false);
    expect(isGatewayOnline(null, now)).toBe(false);

    expect(isOptOutMessage('STOP')).toBe(true);
    expect(isOptOutMessage('band')).toBe(true);
    expect(isOptOutMessage('बंद')).toBe(true);
    expect(isOptOutMessage('থামুন')).toBe(true);
    expect(isOptOutMessage('ବନ୍ଦ')).toBe(true);
    expect(isOptOutMessage('hello')).toBe(false);
  });
});

describe('WhatsApp templates in all 4 languages', () => {
  const langs = ['en', 'hi', 'bn', 'or'] as const;
  const keys = Object.keys(WA_TEMPLATES) as WaTemplateKey[];

  it('has identical placeholder sets across en, hi, bn, or and no links in OTP', () => {
    const extractPlaceholders = (s: string) =>
      Array.from(s.matchAll(/\{([a-zA-Z0-9_]+)\}/g), (m) => m[1]).sort();

    for (const key of keys) {
      const enText = WA_TEMPLATES[key].en;
      const enVars = extractPlaceholders(enText);
      for (const lang of langs) {
        const text = WA_TEMPLATES[key][lang];
        expect(text.length).toBeGreaterThan(0);
        expect(extractPlaceholders(text)).toEqual(enVars);
        if (key === 'otp') {
          expect(text).not.toMatch(/https?:\/\//i);
        }
      }
    }

    const rendered = renderWaTemplate('otp', 'hi', { brand: 'ShopSathi', code: '123456' });
    expect(rendered).toContain('123456');
    expect(rendered).toContain('ShopSathi');
  });
});
