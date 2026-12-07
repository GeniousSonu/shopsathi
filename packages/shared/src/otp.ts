export const OTP_LENGTH = 6;
export const OTP_TTL_MS = 5 * 60 * 1000;
export const OTP_MAX_ATTEMPTS = 3;
export const OTP_RESEND_COOLDOWN_MS = 60 * 1000;
export const OTP_PHONE_HOURLY_LIMIT = 3;
export const OTP_ORG_HOURLY_LIMIT = 10;

export type OtpPurpose = 'coin_redeem' | 'customer_verify' | 'owner_recovery';

export type OtpFailureReason = 'consumed' | 'expired' | 'locked' | 'invalid';

/**
 * Generates a cryptographically secure 6-digit numeric OTP without modulo bias.
 */
export function generateNumericOtp(): string {
  const buf = new Uint32Array(1);
  const maxValid = 4_294_000_000; // multiple of 1_000_000 below 2^32
  while (true) {
    crypto.getRandomValues(buf);
    const val = buf[0] ?? 0;
    if (val < maxValid) {
      return String(val % 1_000_000).padStart(OTP_LENGTH, '0');
    }
  }
}

/**
 * Constant-time string comparison for HMAC hex digests.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/**
 * Checks whether a new OTP can be requested after the 60-second cooldown.
 */
export function canResendOtp(
  lastCreatedAtMs: number,
  nowMs = Date.now(),
): { allowed: boolean; waitSeconds: number } {
  const elapsed = nowMs - lastCreatedAtMs;
  if (elapsed >= OTP_RESEND_COOLDOWN_MS) {
    return { allowed: true, waitSeconds: 0 };
  }
  return {
    allowed: false,
    waitSeconds: Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000),
  };
}

/**
 * Pure OTP verification state machine.
 */
export function evaluateOtpVerification(params: {
  expectedHash: string;
  candidateHash: string;
  expiresAtMs: number;
  attempts: number;
  consumedAtMs: number | null;
  nowMs?: number;
}): { ok: boolean; reason?: OtpFailureReason; nextAttempts: number } {
  const now = params.nowMs ?? Date.now();
  if (params.consumedAtMs !== null) {
    return { ok: false, reason: 'consumed', nextAttempts: params.attempts };
  }
  if (params.attempts >= OTP_MAX_ATTEMPTS) {
    return { ok: false, reason: 'locked', nextAttempts: params.attempts };
  }
  if (now > params.expiresAtMs) {
    return { ok: false, reason: 'expired', nextAttempts: params.attempts };
  }
  if (!constantTimeEqual(params.expectedHash, params.candidateHash)) {
    const nextAttempts = params.attempts + 1;
    return {
      ok: false,
      reason: nextAttempts >= OTP_MAX_ATTEMPTS ? 'locked' : 'invalid',
      nextAttempts,
    };
  }
  return { ok: true, nextAttempts: params.attempts };
}

/**
 * Enforces hourly OTP rate limits per phone (3/hr) and per org (10/hr).
 */
export function checkOtpRateLimits(params: {
  phoneCountLastHour: number;
  orgCountLastHour: number;
}): { allowed: boolean; reason?: 'phone_rate_limit' | 'org_rate_limit' } {
  if (params.phoneCountLastHour >= OTP_PHONE_HOURLY_LIMIT) {
    return { allowed: false, reason: 'phone_rate_limit' };
  }
  if (params.orgCountLastHour >= OTP_ORG_HOURLY_LIMIT) {
    return { allowed: false, reason: 'org_rate_limit' };
  }
  return { allowed: true };
}

