import { verifyAuthenticationResponse } from 'https://esm.sh/@simplewebauthn/server@13.1.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { base64UrlToBytes, getServiceClients, getWebAuthnConfig } from '../_shared/webauthn.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const { admin } = getServiceClients(null);
  const body = await req.json();
  const { response, challenge } = body ?? {};
  if (!response?.id || !challenge) {
    return jsonResponse({ error: 'Authentication failed' }, 400);
  }

  const { data: chRow } = await admin
    .from('webauthn_challenges')
    .select('*')
    .eq('challenge', challenge)
    .eq('kind', 'login')
    .is('used_at', null)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle();

  if (!chRow) return jsonResponse({ error: 'Authentication failed' }, 401);

  await admin
    .from('webauthn_challenges')
    .update({ used_at: new Date().toISOString() })
    .eq('id', chRow.id);

  const { data: cred } = await admin
    .from('webauthn_credentials')
    .select('*')
    .eq('credential_id', response.id)
    .is('revoked_at', null)
    .maybeSingle();

  if (!cred) return jsonResponse({ error: 'Authentication failed' }, 401);

  const { data: mem } = await admin
    .from('memberships')
    .select('org_id, role, active, business_id, permissions, max_discount_percent')
    .eq('user_id', cred.user_id)
    .eq('org_id', cred.org_id)
    .eq('active', true)
    .limit(1)
    .maybeSingle();

  if (!mem) return jsonResponse({ error: 'Authentication failed' }, 401);

  if (mem.role !== 'owner') {
    const { data: org } = await admin
      .from('organizations')
      .select('allow_staff_passkeys')
      .eq('id', cred.org_id)
      .maybeSingle();
    if (org && org.allow_staff_passkeys === false) {
      return jsonResponse({ error: 'Authentication failed' }, 403);
    }
  }

  const { rpID, expectedOrigins } = getWebAuthnConfig(req);
  const verification = await verifyAuthenticationResponse({
    response,
    expectedChallenge: challenge,
    expectedOrigin: expectedOrigins,
    expectedRPID: rpID,
    requireUserVerification: true,
    credential: {
      id: cred.credential_id,
      publicKey: base64UrlToBytes(cred.public_key),
      counter: Number(cred.sign_count ?? 0),
      transports: Array.isArray(cred.transports) ? cred.transports : ['internal'],
    },
  });

  if (!verification.verified) {
    return jsonResponse({ error: 'Authentication failed' }, 401);
  }

  await admin
    .from('webauthn_credentials')
    .update({
      sign_count: verification.authenticationInfo.newCounter,
      last_used_at: new Date().toISOString(),
    })
    .eq('id', cred.id);

  const { data: userRes } = await admin.auth.admin.getUserById(cred.user_id);
  const email = userRes.user?.email;
  if (!email) return jsonResponse({ error: 'Authentication failed' }, 401);

  const { data: linkData, error: linkErr } = await admin.auth.admin.generateLink({
    type: 'magiclink',
    email,
  });

  if (linkErr || !linkData.properties?.hashed_token) {
    return jsonResponse({ error: 'Could not issue session' }, 500);
  }

  return jsonResponse({
    verified: true,
    tokenHash: linkData.properties.hashed_token,
    email,
    userId: cred.user_id,
    orgId: cred.org_id,
    role: mem.role,
  });
});

