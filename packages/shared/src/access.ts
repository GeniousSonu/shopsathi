export type SubscriptionPlan = 'trial' | 'one_time';
export type SubscriptionStatus = 'trial' | 'active' | 'expired' | 'suspended';
export type AccessState = 'full' | 'grace' | 'read_only';

export interface SubscriptionSnapshot {
  plan: SubscriptionPlan;
  status: SubscriptionStatus;
  startsAt: string;
  endsAt: string | null;
  source: 'manual' | 'payment';
  paymentRef?: string | null;
  notes?: string | null;
  updatedAt?: string;
}

export interface AccessEvaluation {
  state: AccessState;
  daysLeft: number | null;
  graceDaysLeft: number;
}

export const DEFAULT_TRIAL_DAYS = 30;
export const DEFAULT_GRACE_DAYS = 7;

/**
 * Pure entitlement evaluation.
 * - active + endsAt=null (lifetime) or future endsAt -> 'full'
 * - trial before endsAt -> 'full'
 * - within graceDays after endsAt -> 'grace'
 * - past graceDays or suspended/expired -> 'read_only'
 */
export function getAccessState(
  subscription: SubscriptionSnapshot | null | undefined,
  now: Date = new Date(),
  graceDays = DEFAULT_GRACE_DAYS,
): AccessEvaluation {
  if (!subscription) {
    return { state: 'full', daysLeft: DEFAULT_TRIAL_DAYS, graceDaysLeft: graceDays };
  }

  const nowMs = now.getTime();
  const dayMs = 24 * 60 * 60 * 1000;

  if (subscription.status === 'suspended' || subscription.status === 'expired') {
    return { state: 'read_only', daysLeft: 0, graceDaysLeft: 0 };
  }

  if (subscription.status === 'active' && !subscription.endsAt) {
    return { state: 'full', daysLeft: null, graceDaysLeft: graceDays };
  }

  if (!subscription.endsAt) {
    return { state: 'full', daysLeft: null, graceDaysLeft: graceDays };
  }

  const endsMs = Date.parse(subscription.endsAt);
  if (Number.isNaN(endsMs)) {
    return { state: 'full', daysLeft: null, graceDaysLeft: graceDays };
  }

  if (nowMs <= endsMs) {
    const daysLeft = Math.max(0, Math.ceil((endsMs - nowMs) / dayMs));
    return { state: 'full', daysLeft, graceDaysLeft: graceDays };
  }

  const graceEndsMs = endsMs + graceDays * dayMs;
  if (nowMs <= graceEndsMs) {
    const graceDaysLeft = Math.max(0, Math.ceil((graceEndsMs - nowMs) / dayMs));
    return { state: 'grace', daysLeft: 0, graceDaysLeft };
  }

  return { state: 'read_only', daysLeft: 0, graceDaysLeft: 0 };
}

