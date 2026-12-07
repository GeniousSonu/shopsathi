import { describe, expect, it } from 'vitest';
import { formatBillNumber, generateUuidV7 } from './ids.js';

describe('UUIDv7 and bill numbers', () => {
  it('generates valid time-ordered UUIDv7 strings', () => {
    const id1 = generateUuidV7(1700000000000);
    const id2 = generateUuidV7(1700000001000);
    expect(id1).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(id2 > id1).toBe(true);
  });

  it('formats offline bill numbers per PRD 6.2', () => {
    expect(formatBillNumber('SHO', 'D1', 123)).toBe('SHO-D1-000123');
    expect(() => formatBillNumber('SHO', 'D1', 0)).toThrow(RangeError);
  });
});
