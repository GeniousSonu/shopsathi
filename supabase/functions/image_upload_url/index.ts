import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { checkRateLimit, rateLimitResponse } from '../_shared/rateLimit.ts';

const MAX_MAIN_BYTES = 150 * 1024;
const MAX_THUMB_BYTES = 20 * 1024;
const DEFAULT_QUOTA_BYTES = 100 * 1024 * 1024;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return jsonResponse({ error: 'Unauthorized', code: 'UNAUTHORIZED' }, 401);

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const caller = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData } = await caller.auth.getUser();
    if (!userData.user) return jsonResponse({ error: 'Unauthorized', code: 'UNAUTHORIZED' }, 401);

    const rl = checkRateLimit(`image-upload-url:${userData.user.id}`, 60, 60_000);
    if (!rl.allowed) return rateLimitResponse(rl.retryAfterSeconds);

    const { image_id, business_id, bytes, thumb_bytes = 0, mime } = await req.json();
    if (
      !image_id ||
      !business_id ||
      typeof bytes !== 'number' ||
      bytes <= 0 ||
      bytes > MAX_MAIN_BYTES ||
      typeof thumb_bytes !== 'number' ||
      thumb_bytes < 0 ||
      thumb_bytes > MAX_THUMB_BYTES ||
      (mime !== 'image/webp' && mime !== 'image/jpeg')
    ) {
      return jsonResponse(
        { error: 'Invalid image upload parameters', code: 'INVALID_IMAGE_PARAMS' },
        400,
      );
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: biz } = await admin
      .from('businesses')
      .select('id, org_id')
      .eq('id', business_id)
      .maybeSingle();
    if (!biz) return jsonResponse({ error: 'Business not found', code: 'NOT_FOUND' }, 404);

    // Check membership & products.edit permission
    const { data: memberships } = await admin
      .from('memberships')
      .select('role, business_id, permissions, active')
      .eq('user_id', userData.user.id)
      .eq('org_id', biz.org_id)
      .eq('active', true);

    const allowed = (memberships ?? []).some(
      (m) =>
        (m.business_id === null || m.business_id === business_id) &&
        (m.role === 'owner' ||
          Boolean((m.permissions as Record<string, unknown>)?.can_edit_products)),
    );
    if (!allowed) {
      return jsonResponse({ error: 'Permission denied', code: 'PERMISSION_DENIED' }, 403);
    }

    // Check subscription is not expired/suspended
    const { data: sub } = await admin
      .from('subscriptions')
      .select('status, ends_at')
      .eq('org_id', biz.org_id)
      .maybeSingle();
    if (sub) {
      const expired =
        sub.status === 'suspended' ||
        sub.status === 'expired' ||
        (sub.ends_at && Date.now() > Date.parse(sub.ends_at) + 7 * 86400_000);
      if (expired) {
        return jsonResponse({ error: 'Plan ended', code: 'PLAN_EXPIRED' }, 403);
      }
    }

    // Check org storage quota
    const quotaBytes = Math.max(
      1024 * 1024,
      Number(Deno.env.get('IMAGE_QUOTA_BYTES_PER_ORG') ?? DEFAULT_QUOTA_BYTES),
    );
    const { data: usage } = await admin
      .from('storage_usage')
      .select('bytes')
      .eq('org_id', biz.org_id)
      .maybeSingle();
    const usedBytes = Number(usage?.bytes ?? 0);
    if (usedBytes + bytes + thumb_bytes > quotaBytes) {
      return jsonResponse(
        { error: 'Photo storage is full. Contact support.', code: 'QUOTA_EXCEEDED' },
        403,
      );
    }

    const ext = mime === 'image/webp' ? 'webp' : 'jpg';
    const path = `${biz.org_id}/${business_id}/products/${image_id}.${ext}`;
    const thumbPath = `${biz.org_id}/${business_id}/products/${image_id}_t.${ext}`;

    const [mainSigned, thumbSigned] = await Promise.all([
      admin.storage.from('product-images').createSignedUploadUrl(path),
      admin.storage.from('product-images').createSignedUploadUrl(thumbPath),
    ]);

    if (mainSigned.error || thumbSigned.error) {
      return jsonResponse(
        {
          error: mainSigned.error?.message ?? thumbSigned.error?.message ?? 'Signed URL failed',
          code: 'STORAGE_ERROR',
        },
        500,
      );
    }

    return jsonResponse({
      path,
      thumbPath,
      mainUploadUrl: mainSigned.data.signedUrl,
      thumbUploadUrl: thumbSigned.data.signedUrl,
      quotaBytes,
      usedBytes,
    });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unexpected error', code: 'SERVER_ERROR' },
      500,
    );
  }
});
