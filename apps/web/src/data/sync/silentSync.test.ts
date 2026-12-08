import { describe, expect, it } from 'vitest';
import { getOrgDbName } from '../../lib/db';
import { consumeResetNotice } from './silentSync';

describe('silentSync & per-org DB helpers', () => {
  it('generates distinct IndexedDB names per org', () => {
    const a = getOrgDbName('org-alpha-1');
    const b = getOrgDbName('org-beta-2');
    expect(a).toBe('tillivo_org_org-alpha-1');
    expect(b).toBe('tillivo_org_org-beta-2');
    expect(a).not.toBe(b);
  });

  it('consumes reset notice from sessionStorage once', () => {
    sessionStorage.setItem('tillivo:reset_notice', '1');
    expect(consumeResetNotice()).toBe(true);
    expect(consumeResetNotice()).toBe(false);
  });
});

