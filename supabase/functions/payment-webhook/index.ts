import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

/**
 * Payment webhook stub (disabled until payment integration milestone).
 * Future flow:
 * 1. Verify provider signature (e.g., Razorpay X-Razorpay-Signature HMAC-SHA256).
 * 2. Extract org_id and payment_ref from verified webhook payload.
 * 3. Call grant-access (or upsert subscriptions with plan='one_time', status='active', ends_at=null, source='payment').
 */
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  return jsonResponse(
    {
      error: 'Payment webhook is not enabled yet. See docs/PAYMENTS_PLAN.md.',
      code: 'not_implemented',
    },
    501,
  );
});

