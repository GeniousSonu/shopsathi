import { generateAuthenticationOptions } from 'https://esm.sh/@simplewebauthn/server@13.1.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { getServiceClients, getWebAuthnConfig } from '../_shared/webauthn.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405);

  const { admin } = getServiceClients(null);
  const { rpID } = getWebAuthnConfig(req);

  const options = await generateAuthenticationOptions({
    rpID,
    userVerification: 'required',
  });

  await admin.from('webauthn_challenges').insert({
    challenge: options.challenge,
    kind: 'login',
  });

  return jsonResponse({ options });
});

