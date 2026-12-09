import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getServiceClients } from '../_shared/webauthn.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return jsonResponse({ error: 'Unauthorized' }, 401);

  const { caller, admin } = getServiceClients(authHeader);
  const { data: userData } = await caller!.auth.getUser();
  const user = userData.user;
  if (!user) return jsonResponse({ error: 'Unauthorized' }, 401);

  const { credentialId } = (await req.json()) ?? {};
  if (!credentialId) return jsonResponse({ error: 'Missing credentialId' }, 400);

  const { data: cred } = await admin
    .from('webauthn_credentials')
    .select('id, user_id, org_id')
    .eq('credential_id', credentialId)
    .is('revoked_at', null)
    .maybeSingle();

  if (!cred) return jsonResponse({ error: 'Not found' }, 404);

  if (cred.user_id !== user.id) {
    const { data: mem } = await admin
      .from('memberships')
      .select('role, active')
      .eq('user_id', user.id)
      .eq('org_id', cred.org_id)
      .eq('role', 'owner')
      .eq('active', true)
      .maybeSingle();
    if (!mem) return jsonResponse({ error: 'Forbidden' }, 403);
  }

  await admin
    .from('webauthn_credentials')
    .update({ revoked_at: new Date().toISOString() })
    .eq('id', cred.id);

  return jsonResponse({ revoked: true });
});

