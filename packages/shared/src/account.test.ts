import { describe, expect, it } from 'vitest';
import {
  describeDevice,
  deviceKindFromLabel,
  initialsOf,
  isValidEmail,
  normalizeEmail,
  passwordStrength,
  relativeTimeParts,
} from './account';

describe('email', () => {
  it('normalizes case and whitespace', () => {
    expect(normalizeEmail('  Ramesh.Shop@Gmail.COM ')).toBe('ramesh.shop@gmail.com');
  });
  it('validates shape', () => {
    expect(isValidEmail('owner@shop.in')).toBe(true);
    expect(isValidEmail('first_last+tag@example.co')).toBe(true);
    expect(isValidEmail('no-at-sign.com')).toBe(false);
    expect(isValidEmail('a@b')).toBe(false);
    expect(isValidEmail('a b@c.com')).toBe(false);
  });
});

describe('passwordStrength', () => {
  it('scores length and variety', () => {
    expect(passwordStrength('abc')).toBe(0);
    expect(passwordStrength('aaaaaaaa')).toBe(0);
    expect(passwordStrength('123456789')).toBe(0);
    expect(passwordStrength('shoes22')).toBe(1);
    expect(passwordStrength('Bazaar-Shoes-2026')).toBe(4);
  });
});

describe('describeDevice', () => {
  it('detects common phones and desktops', () => {
    const android =
      'Mozilla/5.0 (Linux; Android 13; SM-A145F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36';
    expect(describeDevice(android)).toMatchObject({
      browser: 'Chrome',
      os: 'Android',
      kind: 'phone',
    });
    const samsung = `${android} SamsungBrowser/23.0`;
    expect(describeDevice(samsung).browser).toBe('Samsung Internet');
    const iphone =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';
    expect(describeDevice(iphone)).toMatchObject({ browser: 'Safari', os: 'iOS', kind: 'phone' });
    const edge =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36 Edg/120.0';
    expect(describeDevice(edge)).toMatchObject({ browser: 'Edge', os: 'Windows', kind: 'desktop' });
    expect(describeDevice(edge).label).toBe('Edge on Windows');
  });
  it('maps stored labels back to an icon kind', () => {
    expect(deviceKindFromLabel('Chrome on Android')).toBe('phone');
    expect(deviceKindFromLabel('Safari on iPadOS')).toBe('tablet');
    expect(deviceKindFromLabel('Desktop Browser')).toBe('desktop');
  });
});

describe('initialsOf', () => {
  it('uses first and last word, Unicode-safe', () => {
    expect(initialsOf('Ramesh Kumar Sharma')).toBe('RS');
    expect(initialsOf('ramesh')).toBe('R');
    expect(initialsOf('  ')).toBe('?');
    expect(initialsOf('রমেশ দাস')).toBe('রদ');
  });
});

describe('relativeTimeParts', () => {
  it('picks the largest whole unit', () => {
    const now = 1_000_000_000_000;
    expect(relativeTimeParts(now - 30_000, now)).toEqual({ value: -30, unit: 'second' });
    expect(relativeTimeParts(now - 5 * 60_000, now)).toEqual({ value: -5, unit: 'minute' });
    expect(relativeTimeParts(now - 3 * 3600_000, now)).toEqual({ value: -3, unit: 'hour' });
    expect(relativeTimeParts(now - 2 * 86400_000, now)).toEqual({ value: -2, unit: 'day' });
  });
});
