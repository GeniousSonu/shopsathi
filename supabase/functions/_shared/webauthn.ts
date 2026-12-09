import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

export function getWebAuthnConfig(req: Request): {
  rpID: string;
  rpName: string;
  expectedOrigins: string[];
} {
  const configuredRpId = Deno.env.get('WEBAUTHN_RP_ID');
  const configuredOrigins = Deno.env.get('WEBAUTHN_EXPECTED_ORIGINS');
  const originHeader = req.headers.get('origin') || 'https://tillivo.pages.dev';

  let fallbackRpId = 'tillivo.pages.dev';
  try {
    fallbackRpId = new URL(originHeader).hostname;
  } catch {
    // keep default
  }

  const rpID = configuredRpId?.trim() || fallbackRpId;
  const expectedOrigins = configuredOrigins
    ? configuredOrigins
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : [originHeader, 'https://tillivo.pages.dev'];

  return {
    rpID,
    rpName: 'Tillivo',
    expectedOrigins,
  };
}

export function getServiceClients(authHeader: string | null) {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  const caller = authHeader
    ? createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authHeader } },
        auth: { autoRefreshToken: false, persistSession: false },
      })
    : null;

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  return { caller, admin };
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlToBytes(b64u: string): Uint8Array {
  const pad = b64u.length % 4 === 0 ? '' : '='.repeat(4 - (b64u.length % 4));
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/') + pad;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

