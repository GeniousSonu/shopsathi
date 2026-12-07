import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { generateRecoveryCodes, sha256Hex } from '../_shared/crypto.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return jsonResponse({ error: 'Unauthorized' }, 401);

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: callerData } = await callerClient.auth.getUser();
    if (!callerData.user) return jsonResponse({ error: 'Unauthorized' }, 401);

    const { orgId } = await req.json();
    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: ownerCheck } = await admin
      .from('memberships')
      .select('id')
      .eq('user_id', callerData.user.id)
      .eq('org_id', orgId)
      .eq('role', 'owner')
      .eq('active', true)
      .maybeSingle();
    if (!ownerCheck) return jsonResponse({ error: 'Forbidden' }, 403);

    await admin
      .from('recovery_codes')
      .delete()
      .eq('user_id', callerData.user.id)
      .eq('org_id', orgId);

    const codes = generateRecoveryCodes(10);
    const rows = await Promise.all(
      codes.map(async (c) => ({
        user_id: callerData.user.id,
        org_id: orgId,
        code_hash: await sha256Hex(c),
      })),
    );
    await admin.from('recovery_codes').insert(rows);

    return jsonResponse({ recoveryCodes: codes });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected error' }, 500);
  }
});
