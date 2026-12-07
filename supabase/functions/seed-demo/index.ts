import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Clean up expired demo orgs
    await admin
      .from('organizations')
      .delete()
      .eq('is_demo', true)
      .lt('demo_expires_at', new Date().toISOString());

    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
    const { data: org, error } = await admin
      .from('organizations')
      .insert({ name: 'Bazaar Demo Group', is_demo: true, demo_expires_at: expiresAt })
      .select()
      .single();
    if (error) return jsonResponse({ error: error.message }, 500);

    return jsonResponse({ orgId: org.id, demoExpiresAt: expiresAt });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected error' }, 500);
  }
});

