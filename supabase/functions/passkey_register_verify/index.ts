import { verifyRegistrationResponse } from 'https://esm.sh/@simplewebauthn/server@13.1.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { bytesToBase64Url, getServiceClients, getWebAuthnConfig } from '../_shared/webauthn.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return jsonResponse({ error: 'Unauthorized' }, 401);

  const { caller, admin } = getServiceClients(authHeader);
  const { data: userData } = await caller!.auth.getUser();
  const user = userData.user;
  if (!user) return jsonResponse({ error: 'Unauthorized' }, 401);

  const body = await req.json();
  const { response, challenge, deviceLabel } = body ?? {};
  if (!response || !challenge) {
    return jsonResponse({ error: 'Missing registration payload' }, 400);
  }

  const { data: chRow } = await admin
    .from('webauthn_challenges')
    .select('*')
    .eq('challenge', challenge)
    .eq('user_id', user.id)
    .eq('kind', 'register')
    .is('used_at', null)
    .gt('expires_at', new Date().toISOString())
    .maybeSingle();

  if (!chRow) return jsonResponse({ error: 'Invalid or expired challenge' }, 400);

  await admin
    .from('webauthn_challenges')
    .update({ used_at: new Date().toISOString() })
    .eq('id', chRow.id);

  const { rpID, expectedOrigins } = getWebAuthnConfig(req);
  const verification = await verifyRegistrationResponse({
    response,
    expectedChallenge: challenge,
    expectedOrigin: expectedOrigins,
    expectedRPID: rpID,
    requireUserVerification: true,
  });

  if (!verification.verified || !verification.registrationInfo) {
    return jsonResponse({ error: 'Passkey verification failed' }, 400);
  }

  const { credential } = verification.registrationInfo;
  const publicKeyB64u = bytesToBase64Url(credential.publicKey);

  await admin.from('webauthn_credentials').insert({
    user_id: user.id,
    org_id: chRow.org_id,
    credential_id: credential.id,
    public_key: publicKeyB64u,
    sign_count: credential.counter,
    transports: response.response?.transports ?? ['internal'],
    device_label: String(deviceLabel || 'Phone').slice(0, 60),
  });

  return jsonResponse({ verified: true, credentialId: credential.id });
});

