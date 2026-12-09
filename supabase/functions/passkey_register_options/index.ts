import { generateRegistrationOptions } from 'https://esm.sh/@simplewebauthn/server@13.1.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getServiceClients, getWebAuthnConfig } from '../_shared/webauthn.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return jsonResponse({ error: 'Unauthorized' }, 401);

  const { caller, admin } = getServiceClients(authHeader);
  const { data: userData } = await caller!.auth.getUser();
  const user = userData.user;
  if (!user) return jsonResponse({ error: 'Unauthorized' }, 401);

  const { data: mem } = await admin
    .from('memberships')
    .select('org_id, role, active')
    .eq('user_id', user.id)
    .eq('active', true)
    .limit(1)
    .maybeSingle();

  if (!mem) return jsonResponse({ error: 'Membership not found' }, 403);

  const { data: org } = await admin
    .from('organizations')
    .select('allow_staff_passkeys')
    .eq('id', mem.org_id)
    .maybeSingle();

  if (mem.role !== 'owner' && org && org.allow_staff_passkeys === false) {
    return jsonResponse({ error: 'Passkeys disabled for staff' }, 403);
  }

  const { data: existing } = await admin
    .from('webauthn_credentials')
    .select('credential_id, transports')
    .eq('user_id', user.id)
    .is('revoked_at', null);

  const { rpID, rpName } = getWebAuthnConfig(req);
  const username = (user.user_metadata?.username as string) || user.email || user.id;
  const displayName = (user.user_metadata?.display_name as string) || username;

  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userName: username,
    userDisplayName: displayName,
    attestationType: 'none',
    authenticatorSelection: {
      authenticatorAttachment: 'platform',
      residentKey: 'required',
      userVerification: 'required',
    },
    excludeCredentials: (existing ?? []).map((c) => ({
      id: c.credential_id,
      transports: Array.isArray(c.transports) ? c.transports : ['internal'],
    })),
  });

  await admin.from('webauthn_challenges').insert({
    challenge: options.challenge,
    user_id: user.id,
    org_id: mem.org_id,
    kind: 'register',
  });

  return jsonResponse({ options });
});

