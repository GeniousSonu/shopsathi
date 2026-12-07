/**
 * Privacy-safe observability wrapper (PRD 16).
 * No-op when VITE_POSTHOG_KEY / VITE_SENTRY_DSN are unset.
 * Never sends phone numbers, names, bill amounts, or item names.
 */

export type AllowedEventName =
  | 'signup_completed'
  | 'onboarding_step_completed'
  | 'product_added'
  | 'scan_success'
  | 'scan_failed'
  | 'bill_started'
  | 'bill_completed'
  | 'discount_approval_requested'
  | 'print_success'
  | 'print_failed'
  | 'whatsapp_opened'
  | 'coin_redeemed'
  | 'sync_failed'
  | 'language_changed'
  | 'demo_started';

export interface SafeEventProps {
  itemCount?: number;
  durationMs?: number;
  coinRedeemed?: boolean;
  language?: string;
}

const posthogKey = import.meta.env.VITE_POSTHOG_KEY as string | undefined;
const posthogHost =
  (import.meta.env.VITE_POSTHOG_HOST as string | undefined) || 'https://us.i.posthog.com';

export function trackEvent(event: AllowedEventName, props: SafeEventProps = {}): void {
  if (!posthogKey || typeof fetch !== 'function' || !navigator.onLine) return;
  const safeProps: SafeEventProps = {
    ...(props.itemCount !== undefined ? { itemCount: props.itemCount } : {}),
    ...(props.durationMs !== undefined ? { durationMs: props.durationMs } : {}),
    ...(props.coinRedeemed !== undefined ? { coinRedeemed: props.coinRedeemed } : {}),
    ...(props.language !== undefined ? { language: props.language } : {}),
  };
  void fetch(`${posthogHost}/capture/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      api_key: posthogKey,
      event,
      properties: safeProps,
      distinct_id: 'anonymous_device',
    }),
  }).catch(() => undefined);
}

