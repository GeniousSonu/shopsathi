# Tillivo Future Payments Integration Plan

This document outlines how to wire a payment gateway (Razorpay, PhonePe, or Cashfree) into Tillivo's existing `subscriptions` and access-control foundation without changing the client entitlement model (`getAccessState`).

## Current Foundation (Already Built)

- **`subscriptions` table:** Stores `org_id`, `plan` (`trial` | `paid` | `lifetime` | `custom`), `status` (`trial` | `active` | `grace` | `expired` | `suspended`), `starts_at`, `ends_at`, `source`, and `payment_ref`.
- **`getAccessState()` (`packages/shared/src/access.ts`):** Pure entitlement evaluator returning `'active' | 'grace' | 'read_only'`.
- **`payment-webhook` Edge Function (`supabase/functions/payment-webhook/index.ts`):** Currently returns `501 Not Implemented` as a placeholder endpoint.

## Integration Steps (When Ready)

1. **Checkout Session Creation:**
   - Add a `create-checkout` Edge Function authenticated with the owner's JWT.
   - Create an order/payment link with the gateway for the chosen plan (e.g. 1-year or lifetime) including `metadata: { org_id }`.
2. **Webhook Verification (`payment-webhook`):**
   - Verify the gateway's HMAC signature header using a Supabase Edge Function secret (e.g. `RAZORPAY_WEBHOOK_SECRET`).
   - Record the gateway `event_id` in an idempotency table (`payment_events`) so duplicate deliveries are ignored.
   - Upsert `subscriptions` with `status = 'active'`, `plan = 'paid'` (or `'lifetime'`), `ends_at`, `source = 'razorpay'`, and `payment_ref = payment_id`.
3. **Client Refresh:**
   - Existing `silentSync` already refreshes `subscriptions` periodically and on focus/realtime, so the shop automatically transitions from `read_only` or `trial` to `active` within seconds.
4. **Constraints:**
   - Never embed gateway secret keys in `apps/web`.
   - Never trust client-side payment callbacks without server-side webhook verification.
