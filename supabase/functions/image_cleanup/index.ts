import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  try {
    // This function deletes storage objects and rows, and it runs with verify_jwt = false
    // so the keep-alive Worker cron can call it. The shared secret is therefore the ONLY
    // thing standing between the public internet and a delete loop: fail closed when it is
    // not configured instead of treating "no secret" as "allow everyone".
    const secret = Deno.env.get('IMAGE_CLEANUP_SECRET');
    if (!secret) {
      console.error(JSON.stringify({ event: 'image_cleanup_misconfigured' }));
      return jsonResponse({ error: 'Cleanup secret is not configured' }, 500);
    }
    if (req.headers.get('x-cleanup-secret') !== secret) {
      return jsonResponse({ error: 'Forbidden' }, 403);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const now = Date.now();
    const sevenDaysAgo = new Date(now - 7 * 86400_000).toISOString();
    const threeDaysAgo = new Date(now - 3 * 86400_000).toISOString();

    const [{ data: oldOrphans }, { data: stalePending }, { data: prodRefs }, { data: varRefs }] =
      await Promise.all([
        admin
          .from('product_images')
          .select('id, org_id, path, thumb_path, bytes')
          .eq('status', 'orphaned')
          .lt('updated_at', sevenDaysAgo)
          .limit(200),
        admin
          .from('product_images')
          .select('id, org_id, path, thumb_path, bytes')
          .in('status', ['pending', 'rejected'])
          .lt('created_at', threeDaysAgo)
          .limit(200),
        admin.from('products').select('image_id').not('image_id', 'is', null),
        admin.from('variants').select('image_id').not('image_id', 'is', null),
      ]);

    const referenced = new Set<string>([
      ...(prodRefs ?? []).map((r) => r.image_id).filter(Boolean),
      ...(varRefs ?? []).map((r) => r.image_id).filter(Boolean),
    ]);

    const candidates = [...(oldOrphans ?? []), ...(stalePending ?? [])].filter(
      (c) => !referenced.has(c.id),
    );

    const bytesByOrg = new Map<string, number>();
    let deletedCount = 0;

    for (const c of candidates) {
      await admin.storage.from('product-images').remove([c.path, c.thumb_path]);
      await admin.from('product_images').delete().eq('id', c.id);
      bytesByOrg.set(c.org_id, (bytesByOrg.get(c.org_id) ?? 0) + Number(c.bytes ?? 0));
      deletedCount += 1;
    }

    for (const [orgId, freed] of bytesByOrg.entries()) {
      const { data: usage } = await admin
        .from('storage_usage')
        .select('bytes')
        .eq('org_id', orgId)
        .maybeSingle();
      if (usage) {
        const nextBytes = Math.max(0, Number(usage.bytes) - freed);
        await admin
          .from('storage_usage')
          .update({ bytes: nextBytes, updated_at: new Date().toISOString() })
          .eq('org_id', orgId);
      }
    }

    return jsonResponse({ deletedCount, orgsAdjusted: bytesByOrg.size });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected error' }, 500);
  }
});
