export type WaSessionStatus =
  | 'unlinked'
  | 'pairing'
  | 'connected'
  | 'needs_relink'
  | 'paused'
  | 'suspected_banned';

export type WaOutboxKind =
  | 'otp'
  | 'bill'
  | 'coin_update'
  | 'due_reminder'
  | 'owner_alert'
  | 'owner_daily_summary'
  | 'campaign';

export const DEFAULT_HOURLY_CAP = 60;
export const DEFAULT_DAILY_CAP = 300;
export const WARMUP_DAILY_CAP = 50;
export const WARMUP_DAYS = 7;
export const CAMPAIGN_DAILY_CAP = 50;
export const CIRCUIT_BREAKER_THRESHOLD = 5;
export const HEARTBEAT_STALE_MS = 2 * 60 * 1000;
export const OUTBOX_MAX_ATTEMPTS = 3;

const OPT_OUT_KEYWORDS = new Set([
  'stop',
  'band',
  'unsubscribe',
  'optout',
  'opt out',
  'बंद',
  'रोकें',
  'থামুন',
  'বন্ধ',
  'ବନ୍ଦ',
  'ରୋକନ୍ତୁ',
]);

/**
 * Computes effective daily cap: first 7 days of a session are capped at 50/day warm-up.
 */
export function effectiveDailyCap(
  sessionCreatedAtMs: number,
  configuredDailyCap: number,
  nowMs = Date.now(),
): number {
  const ageDays = (nowMs - sessionCreatedAtMs) / (24 * 60 * 60 * 1000);
  if (ageDays < WARMUP_DAYS) {
    return Math.min(configuredDailyCap, WARMUP_DAILY_CAP);
  }
  return configuredDailyCap;
}

/**
 * Checks whether an outbox job is allowed to be sent right now.
 * OTPs bypass hourly caps and opt-outs, but NEVER bypass daily caps, kill switch, or circuit breaker.
 */
export function canSendJob(input: {
  kind: WaOutboxKind;
  sessionStatus: WaSessionStatus;
  killSwitch: boolean;
  optedOut: boolean;
  hasConsent: boolean;
  marketingEnabled?: boolean;
  sentLastHour: number;
  sentToday: number;
  campaignsToday: number;
  hourlyCap: number;
  effectiveDailyCap: number;
}): { allowed: boolean; reason?: string } {
  if (input.killSwitch) {
    return { allowed: false, reason: 'kill_switch' };
  }
  if (input.sessionStatus !== 'connected') {
    return { allowed: false, reason: `session_${input.sessionStatus}` };
  }
  if (input.sentToday >= input.effectiveDailyCap) {
    return { allowed: false, reason: 'daily_cap_reached' };
  }

  if (input.kind === 'otp') {
    return { allowed: true };
  }

  if (input.optedOut) {
    return { allowed: false, reason: 'opted_out' };
  }

  const requiresCustomerConsent =
    input.kind === 'bill' ||
    input.kind === 'coin_update' ||
    input.kind === 'due_reminder' ||
    input.kind === 'campaign';

  if (requiresCustomerConsent && !input.hasConsent) {
    return { allowed: false, reason: 'no_consent' };
  }

  if (input.kind === 'campaign') {
    if (!input.marketingEnabled) {
      return { allowed: false, reason: 'marketing_disabled' };
    }
    if (input.campaignsToday >= CAMPAIGN_DAILY_CAP) {
      return { allowed: false, reason: 'campaign_daily_cap_reached' };
    }
  }

  if (input.sentLastHour >= input.hourlyCap) {
    return { allowed: false, reason: 'hourly_cap_reached' };
  }

  return { allowed: true };
}

/**
 * Outbox retry delay in ms: 30s -> 2m -> 8m.
 */
export function nextRetryDelayMs(attempts: number): number {
  const clamped = Math.max(1, Math.min(attempts, OUTBOX_MAX_ATTEMPTS));
  return 30_000 * Math.pow(4, clamped - 1);
}

/**
 * Socket reconnect backoff in ms: 1s -> 2s -> 4s ... capped at 5 minutes.
 */
export function reconnectBackoffMs(attempt: number): number {
  const base = 1000 * Math.pow(2, Math.max(0, attempt));
  return Math.min(base, 5 * 60 * 1000);
}

/**
 * Returns true if an incoming message is an opt-out command in en/hi/bn/or.
 */
export function isOptOutMessage(text: string): boolean {
  const normalized = text.trim().toLowerCase();
  if (!normalized) return false;
  return OPT_OUT_KEYWORDS.has(normalized);
}

/**
 * Returns true if the gateway heartbeat is fresher than 2 minutes.
 */
export function isGatewayOnline(
  lastBeatIso: string | null | undefined,
  nowMs = Date.now(),
): boolean {
  if (!lastBeatIso) return false;
  const beatMs = Date.parse(lastBeatIso);
  if (Number.isNaN(beatMs)) return false;
  return nowMs - beatMs <= HEARTBEAT_STALE_MS;
}

/**
 * Evaluates circuit breaker state after a send outcome.
 */
export function nextCircuitBreakerState(
  consecutiveFailures: number,
  success: boolean,
): { consecutiveFailures: number; shouldPause: boolean } {
  if (success) {
    return { consecutiveFailures: 0, shouldPause: false };
  }
  const next = consecutiveFailures + 1;
  return {
    consecutiveFailures: next,
    shouldPause: next >= CIRCUIT_BREAKER_THRESHOLD,
  };
}

