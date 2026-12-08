import { describe, expect, it } from 'vitest';
import {
  AUTH_EMAIL_DOMAIN,
  isValidUsername,
  mapAuthError,
  normalizeUsername,
  toAuthEmail,
} from './auth.js';

describe('auth normalization and error mapping', () => {
  it('normalizes capitals, spaces, trailing spaces, unicode NFKC, and strips non-ASCII/emoji', () => {
    expect(normalizeUsername('  Ramesh_Shop  ')).toBe('ramesh_shop');
    expect(normalizeUsername('Ｒａｍｅｓｈ.1')).toBe('ramesh.1');
    expect(normalizeUsername('ramesh 😊 भाई')).toBe('ramesh');
    expect(normalizeUsername('a'.repeat(30))).toHaveLength(20);
  });

  it('validates username length and characters', () => {
    expect(isValidUsername('ab')).toBe(false);
    expect(isValidUsername('ram')).toBe(true);
    expect(isValidUsername('ram.esh_1')).toBe(true);
    expect(isValidUsername('  AB  ')).toBe(false);
  });

  it('builds synthetic email from normalized username and single domain constant', () => {
    expect(toAuthEmail('  Ramesh.1  ')).toBe(`ramesh.1@${AUTH_EMAIL_DOMAIN}`);
    expect(() => toAuthEmail('ab')).toThrow();
  });

  it('maps distinct auth errors cleanly', () => {
    expect(mapAuthError({ isOffline: true })).toEqual({
      key: 'auth.errors.offlineFirstLogin',
    });
    expect(mapAuthError({ status: 400, message: 'Invalid login credentials' })).toEqual({
      key: 'auth.errors.invalidCredentials',
    });
    expect(mapAuthError({ status: 401, message: 'Invalid shop code', isStaff: true })).toEqual({
      key: 'auth.errors.invalidPin',
    });
    expect(mapAuthError({ status: 423, code: 'account_locked' })).toEqual({
      key: 'auth.errors.accountLocked',
    });
    expect(mapAuthError({ status: 429, code: 'rate_limited' })).toEqual({
      key: 'auth.errors.rateLimited',
    });
    expect(mapAuthError({ code: 'missing_shop_data' })).toEqual({
      key: 'auth.errors.missingShopData',
      detailCode: 'ERR_SHOP_DATA_MISSING',
    });
    expect(mapAuthError({ status: 503, message: 'Service unavailable' })).toEqual({
      key: 'auth.errors.serverUnreachable',
      detailCode: 'HTTP_503',
    });
  });
});

