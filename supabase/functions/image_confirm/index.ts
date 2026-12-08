import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

const MAX_MAIN_BYTES = 150 * 1024;
const MAX_THUMB_BYTES = 20 * 1024;

function detectImageMime(bytes: Uint8Array): 'image/webp' | 'image/jpeg' | null {
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  return null;
}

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

    const { image_id } = await req.json();
    if (!image_id) return jsonResponse({ error: 'Missing image_id', code: 'INVALID_INPUT' }, 400);

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: img } = await admin
      .from('product_images')
      .select('id, org_id, business_id, path, thumb_path, mime, status')
      .eq('id', image_id)
      .maybeSingle();

    if (!img) return jsonResponse({ error: 'Image metadata not found', code: 'NOT_FOUND' }, 404);

    // Verify caller has products.edit permission
    const { data: memberships } = await admin
      .from('memberships')
      .select('role, business_id, permissions, active')
      .eq('user_id', userData.user.id)
      .eq('org_id', img.org_id)
      .eq('active', true);
    const allowed = (memberships ?? []).some(
      (m) =>
        (m.business_id === null || m.business_id === img.business_id) &&
        (m.role === 'owner' ||
          Boolean((m.permissions as Record<string, unknown>)?.can_edit_products)),
    );
    if (!allowed)
      return jsonResponse({ error: 'Permission denied', code: 'PERMISSION_DENIED' }, 403);

    if (img.status === 'ready') {
      return jsonResponse({ status: 'ready', id: img.id });
    }

    const [mainDl, thumbDl] = await Promise.all([
      admin.storage.from('product-images').download(img.path),
      admin.storage.from('product-images').download(img.thumb_path),
    ]);

    const failAndCleanup = async (code: string, reason: string) => {
      await admin.storage.from('product-images').remove([img.path, img.thumb_path]);
      await admin
        .from('product_images')
        .update({ status: 'rejected', updated_at: new Date().toISOString() })
        .eq('id', img.id);
      return jsonResponse({ error: reason, code }, 422);
    };

    if (mainDl.error || thumbDl.error || !mainDl.data || !thumbDl.data) {
      return await failAndCleanup('MISSING_OBJECT', 'Uploaded image object not found');
    }

    const mainBuf = new Uint8Array(await mainDl.data.arrayBuffer());
    const thumbBuf = new Uint8Array(await thumbDl.data.arrayBuffer());

    if (mainBuf.byteLength > MAX_MAIN_BYTES || thumbBuf.byteLength > MAX_THUMB_BYTES) {
      return await failAndCleanup('SIZE_EXCEEDED', 'Image exceeds maximum allowed byte size');
    }

    const mainMime = detectImageMime(mainBuf);
    const thumbMime = detectImageMime(thumbBuf);
    if (!mainMime || !thumbMime || mainMime !== img.mime) {
      return await failAndCleanup('INVALID_IMAGE_MIME', 'Invalid or mismatched image bytes');
    }

    const totalBytes = mainBuf.byteLength + thumbBuf.byteLength;
    await admin
      .from('product_images')
      .update({ status: 'ready', bytes: mainBuf.byteLength, updated_at: new Date().toISOString() })
      .eq('id', img.id);

    const { data: usage } = await admin
      .from('storage_usage')
      .select('bytes')
      .eq('org_id', img.org_id)
      .maybeSingle();
    const nextBytes = Number(usage?.bytes ?? 0) + totalBytes;
    await admin.from('storage_usage').upsert({
      org_id: img.org_id,
      bytes: nextBytes,
      updated_at: new Date().toISOString(),
    });

    return jsonResponse({
      status: 'ready',
      id: img.id,
      bytes: totalBytes,
      orgUsedBytes: nextBytes,
    });
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Unexpected error', code: 'SERVER_ERROR' },
      500,
    );
  }
});
