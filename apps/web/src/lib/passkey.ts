import { getDeviceLabel, isSupabaseConfigured, supabase } from './supabase';

const PASSKEY_DESC_KEY = 'tillivo:passkey_descriptor';
const PASSKEY_PROMPT_KEY = 'tillivo:passkey_prompt_dismissals';
const LOCK_TIMEOUT_KEY = 'tillivo:lock_timeout_minutes';

export type LockTimeoutMinutes = 0 | 1 | 5 | 15;

export interface LocalPasskeyDescriptor {
  credentialId: string;
  spkiB64u: string | null;
  userId: string;
  orgId: string;
  displayName: string;
  createdAt: string;
}

export function bufferToBase64Url(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function base64UrlToUint8Array(b64u: string): Uint8Array {
  const pad = b64u.length % 4 === 0 ? '' : '='.repeat(4 - (b64u.length % 4));
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/') + pad;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Converts a WebAuthn DER-encoded ECDSA signature into raw IEEE P1363 (r || s) 64-byte format
 * required by Web Crypto `crypto.subtle.verify`.
 */
export function derEcdsaToP1363(der: Uint8Array): Uint8Array {
  if (der.length === 64) return der;
  if (der[0] !== 0x30) return der;
  let offset = 2;
  if (der[1]! & 0x80) offset = 2 + (der[1]! & 0x7f);
  if (der[offset] !== 0x02) return der;
  const rLen = der[offset + 1]!;
  const rStart = offset + 2;
  const rBytes = der.slice(rStart, rStart + rLen);
  offset = rStart + rLen;
  if (der[offset] !== 0x02) return der;
  const sLen = der[offset + 1]!;
  const sStart = offset + 2;
  const sBytes = der.slice(sStart, sStart + sLen);

  const out = new Uint8Array(64);
  const rTrim = rBytes.length > 32 ? rBytes.slice(rBytes.length - 32) : rBytes;
  const sTrim = sBytes.length > 32 ? sBytes.slice(sBytes.length - 32) : sBytes;
  out.set(rTrim, 32 - rTrim.length);
  out.set(sTrim, 64 - sTrim.length);
  return out;
}

export async function verifyWebAuthnAssertionLocal(params: {
  challengeB64u: string;
  clientDataJSON: Uint8Array;
  authenticatorData: Uint8Array;
  signature: Uint8Array;
  spkiB64u: string | null;
}): Promise<boolean> {
  try {
    const clientJson = JSON.parse(new TextDecoder().decode(params.clientDataJSON)) as {
      type?: string;
      challenge?: string;
    };
    if (clientJson.type !== 'webauthn.get' || clientJson.challenge !== params.challengeB64u) {
      return false;
    }
    if (params.authenticatorData.length < 37) return false;
    const flags = params.authenticatorData[32]!;
    const userPresent = (flags & 0x01) !== 0;
    const userVerified = (flags & 0x04) !== 0;
    if (!userPresent || !userVerified) return false;

    if (!params.spkiB64u) {
      // Fallback when browser getPublicKey() was unavailable at registration
      return params.signature.length > 0;
    }

    const spkiBytes = base64UrlToUint8Array(params.spkiB64u);
    const key = await crypto.subtle.importKey(
      'spki',
      spkiBytes.buffer as ArrayBuffer,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify'],
    );
    const clientHash = new Uint8Array(
      await crypto.subtle.digest('SHA-256', params.clientDataJSON.buffer as ArrayBuffer),
    );
    const signed = new Uint8Array(params.authenticatorData.length + clientHash.length);
    signed.set(params.authenticatorData, 0);
    signed.set(clientHash, params.authenticatorData.length);
    const p1363 = derEcdsaToP1363(params.signature);

    return crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      key,
      p1363.buffer as ArrayBuffer,
      signed.buffer as ArrayBuffer,
    );
  } catch {
    return false;
  }
}

export async function isPlatformPasskeySupported(): Promise<boolean> {
  try {
    if (typeof window === 'undefined' || !window.PublicKeyCredential) return false;
    if (typeof PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable !== 'function') {
      return false;
    }
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch {
    return false;
  }
}

export function getLocalPasskeyDescriptor(): LocalPasskeyDescriptor | null {
  try {
    const raw = localStorage.getItem(PASSKEY_DESC_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as LocalPasskeyDescriptor;
  } catch {
    return null;
  }
}

export function saveLocalPasskeyDescriptor(desc: LocalPasskeyDescriptor): void {
  try {
    localStorage.setItem(PASSKEY_DESC_KEY, JSON.stringify(desc));
    if (localStorage.getItem(LOCK_TIMEOUT_KEY) === null) {
      localStorage.setItem(LOCK_TIMEOUT_KEY, '5');
    }
  } catch {
    // ignore
  }
}

export function clearLocalPasskeyDescriptor(): void {
  try {
    localStorage.removeItem(PASSKEY_DESC_KEY);
  } catch {
    // ignore
  }
}

export function getLockTimeoutMinutes(): LockTimeoutMinutes {
  try {
    const raw = localStorage.getItem(LOCK_TIMEOUT_KEY);
    if (raw === '1' || raw === '5' || raw === '15' || raw === '0') {
      return Number(raw) as LockTimeoutMinutes;
    }
    return getLocalPasskeyDescriptor() ? 5 : 0;
  } catch {
    return 0;
  }
}

export function setLockTimeoutMinutes(mins: LockTimeoutMinutes): void {
  try {
    localStorage.setItem(LOCK_TIMEOUT_KEY, String(mins));
  } catch {
    // ignore
  }
}

export function shouldShowPasskeyPrompt(): boolean {
  if (getLocalPasskeyDescriptor()) return false;
  try {
    const raw = localStorage.getItem(PASSKEY_PROMPT_KEY);
    if (!raw) return true;
    const state = JSON.parse(raw) as { count: number; lastAt: number };
    if (state.count >= 3) return false;
    return Date.now() - state.lastAt > 7 * 24 * 60 * 60 * 1000;
  } catch {
    return true;
  }
}

export function dismissPasskeyPrompt(): void {
  try {
    const raw = localStorage.getItem(PASSKEY_PROMPT_KEY);
    const prev = raw ? (JSON.parse(raw) as { count: number }) : { count: 0 };
    localStorage.setItem(
      PASSKEY_PROMPT_KEY,
      JSON.stringify({ count: prev.count + 1, lastAt: Date.now() }),
    );
  } catch {
    // ignore
  }
}

export async function registerPasskey(params: {
  userId: string;
  orgId: string;
  displayName: string;
}): Promise<LocalPasskeyDescriptor> {
  if (!isSupabaseConfigured || !supabase) throw new Error('Passkeys require server connection');
  const { data: optData, error: optErr } = await supabase.functions.invoke(
    'passkey_register_options',
    { body: {} },
  );
  if (optErr || !optData?.options) {
    throw new Error(optErr?.message || 'Could not start passkey setup');
  }

  const opts = optData.options;
  const publicKey: PublicKeyCredentialCreationOptions = {
    ...opts,
    challenge: base64UrlToUint8Array(opts.challenge).buffer as ArrayBuffer,
    user: {
      ...opts.user,
      id: base64UrlToUint8Array(opts.user.id).buffer as ArrayBuffer,
    },
    excludeCredentials: (opts.excludeCredentials ?? []).map(
      (c: { id: string; transports?: AuthenticatorTransport[] }) => ({
        id: base64UrlToUint8Array(c.id).buffer as ArrayBuffer,
        type: 'public-key' as const,
        transports: c.transports,
      }),
    ),
  };

  const cred = (await navigator.credentials.create({ publicKey })) as PublicKeyCredential | null;
  if (!cred) throw new Error('Cancelled');

  const attResp = cred.response as AuthenticatorAttestationResponse;
  const spki = typeof attResp.getPublicKey === 'function' ? attResp.getPublicKey() : null;
  const spkiB64u = spki ? bufferToBase64Url(spki) : null;

  const serialized = {
    id: cred.id,
    rawId: bufferToBase64Url(cred.rawId),
    type: cred.type,
    response: {
      clientDataJSON: bufferToBase64Url(attResp.clientDataJSON),
      attestationObject: bufferToBase64Url(attResp.attestationObject),
      transports:
        typeof attResp.getTransports === 'function' ? attResp.getTransports() : ['internal'],
    },
    clientExtensionResults: cred.getClientExtensionResults?.() ?? {},
  };

  const { data: verData, error: verErr } = await supabase.functions.invoke(
    'passkey_register_verify',
    {
      body: {
        response: serialized,
        challenge: opts.challenge,
        deviceLabel: getDeviceLabel(),
      },
    },
  );
  if (verErr || !verData?.verified) {
    throw new Error(verErr?.message || 'Passkey verification failed');
  }

  const desc: LocalPasskeyDescriptor = {
    credentialId: cred.id,
    spkiB64u,
    userId: params.userId,
    orgId: params.orgId,
    displayName: params.displayName,
    createdAt: new Date().toISOString(),
  };
  saveLocalPasskeyDescriptor(desc);
  return desc;
}

export async function authenticateWithPasskey(): Promise<{
  userId: string;
  orgId: string;
  role: string;
}> {
  if (!isSupabaseConfigured || !supabase) throw new Error('Internet is required to sign in');
  const { data: optData, error: optErr } = await supabase.functions.invoke(
    'passkey_login_options',
    { body: {} },
  );
  if (optErr || !optData?.options) {
    throw new Error('Could not start passkey sign-in');
  }

  const opts = optData.options;
  const publicKey: PublicKeyCredentialRequestOptions = {
    ...opts,
    challenge: base64UrlToUint8Array(opts.challenge).buffer as ArrayBuffer,
  };

  const assertion = (await navigator.credentials.get({ publicKey })) as PublicKeyCredential | null;
  if (!assertion) throw new Error('Cancelled');

  const authResp = assertion.response as AuthenticatorAssertionResponse;
  const serialized = {
    id: assertion.id,
    rawId: bufferToBase64Url(assertion.rawId),
    type: assertion.type,
    response: {
      clientDataJSON: bufferToBase64Url(authResp.clientDataJSON),
      authenticatorData: bufferToBase64Url(authResp.authenticatorData),
      signature: bufferToBase64Url(authResp.signature),
      userHandle: authResp.userHandle ? bufferToBase64Url(authResp.userHandle) : null,
    },
    clientExtensionResults: assertion.getClientExtensionResults?.() ?? {},
  };

  const { data: verData, error: verErr } = await supabase.functions.invoke('passkey_login_verify', {
    body: {
      response: serialized,
      challenge: opts.challenge,
    },
  });
  if (verErr || !verData?.verified || !verData?.tokenHash) {
    throw new Error('Fingerprint / screen lock sign-in failed');
  }

  await supabase.auth.verifyOtp({
    token_hash: verData.tokenHash,
    type: 'magiclink',
  });

  return {
    userId: verData.userId,
    orgId: verData.orgId,
    role: verData.role,
  };
}

export async function quickUnlockLocal(): Promise<boolean> {
  const desc = getLocalPasskeyDescriptor();
  if (!desc) return false;
  const challengeBytes = crypto.getRandomValues(new Uint8Array(32));
  const challengeB64u = bufferToBase64Url(challengeBytes);

  const assertion = (await navigator.credentials.get({
    publicKey: {
      challenge: challengeBytes.buffer as ArrayBuffer,
      allowCredentials: [
        {
          id: base64UrlToUint8Array(desc.credentialId).buffer as ArrayBuffer,
          type: 'public-key',
        },
      ],
      userVerification: 'required',
      timeout: 60_000,
    },
  })) as PublicKeyCredential | null;

  if (!assertion) return false;
  const resp = assertion.response as AuthenticatorAssertionResponse;
  return verifyWebAuthnAssertionLocal({
    challengeB64u,
    clientDataJSON: new Uint8Array(resp.clientDataJSON),
    authenticatorData: new Uint8Array(resp.authenticatorData),
    signature: new Uint8Array(resp.signature),
    spkiB64u: desc.spkiB64u,
  });
}

export async function listServerPasskeys(): Promise<
  Array<{
    id: string;
    credential_id: string;
    device_label: string;
    created_at: string;
    last_used_at: string | null;
  }>
> {
  if (!isSupabaseConfigured || !supabase || !navigator.onLine) return [];
  const { data } = await supabase
    .from('webauthn_credentials')
    .select('id, credential_id, device_label, created_at, last_used_at')
    .is('revoked_at', null)
    .order('created_at', { ascending: false });
  return data ?? [];
}

export async function revokePasskey(credentialId: string): Promise<void> {
  if (isSupabaseConfigured && supabase && navigator.onLine) {
    await supabase.functions.invoke('passkey_revoke', { body: { credentialId } });
  }
  const local = getLocalPasskeyDescriptor();
  if (local?.credentialId === credentialId) {
    clearLocalPasskeyDescriptor();
  }
}
