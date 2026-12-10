import { describe, expect, it } from 'vitest';
import { bufferToBase64Url, derEcdsaToP1363, verifyWebAuthnAssertionLocal } from './passkey';

describe('passkey local assertion verification', () => {
  it('verifies a valid P-256 WebAuthn assertion offline', async () => {
    const keyPair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
      'sign',
      'verify',
    ]);
    const spki = await crypto.subtle.exportKey('spki', keyPair.publicKey);
    const spkiB64u = bufferToBase64Url(spki);

    const challengeBytes = crypto.getRandomValues(new Uint8Array(32));
    const challengeB64u = bufferToBase64Url(challengeBytes);
    const clientDataJSON = new TextEncoder().encode(
      JSON.stringify({
        type: 'webauthn.get',
        challenge: challengeB64u,
        origin: 'https://tillivo.pages.dev',
      }),
    );
    const authenticatorData = new Uint8Array(37);
    authenticatorData[32] = 0x05; // UP (0x01) + UV (0x04)

    const clientHash = new Uint8Array(await crypto.subtle.digest('SHA-256', clientDataJSON));
    const signed = new Uint8Array(authenticatorData.length + clientHash.length);
    signed.set(authenticatorData, 0);
    signed.set(clientHash, authenticatorData.length);

    const sig = new Uint8Array(
      await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keyPair.privateKey, signed),
    );

    expect(
      await verifyWebAuthnAssertionLocal({
        challengeB64u,
        clientDataJSON,
        authenticatorData,
        signature: sig,
        spkiB64u,
      }),
    ).toBe(true);

    // Fails when UV flag is missing
    const noUvAuth = new Uint8Array(authenticatorData);
    noUvAuth[32] = 0x01;
    expect(
      await verifyWebAuthnAssertionLocal({
        challengeB64u,
        clientDataJSON,
        authenticatorData: noUvAuth,
        signature: sig,
        spkiB64u,
      }),
    ).toBe(false);

    // Fails on wrong challenge
    expect(
      await verifyWebAuthnAssertionLocal({
        challengeB64u: 'wrong-challenge',
        clientDataJSON,
        authenticatorData,
        signature: sig,
        spkiB64u,
      }),
    ).toBe(false);
  });

  it('normalizes DER ECDSA signatures to 64-byte P1363', () => {
    const r = new Uint8Array(32).fill(1);
    const s = new Uint8Array(32).fill(2);
    const der = new Uint8Array([0x30, 68, 0x02, 32, ...r, 0x02, 32, ...s]);
    const p1363 = derEcdsaToP1363(der);
    expect(p1363.length).toBe(64);
    expect(p1363[0]).toBe(1);
    expect(p1363[63]).toBe(2);
  });
});
