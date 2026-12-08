import { describe, expect, it } from 'vitest';
import { getAccessState } from './access.js';

describe('subscription entitlement getAccessState', () => {
  const now = new Date('2026-12-08T12:00:00.000Z');

  it('returns full for active lifetime plan', () => {
    expect(
      getAccessState(
        {
          plan: 'one_time',
          status: 'active',
          startsAt: '2026-12-01T00:00:00.000Z',
          endsAt: null,
          source: 'manual',
        },
        now,
      ),
    ).toEqual({ state: 'full', daysLeft: null, graceDaysLeft: 7 });
  });

  it('returns full with daysLeft during trial', () => {
    const res = getAccessState(
      {
        plan: 'trial',
        status: 'trial',
        startsAt: '2026-12-01T00:00:00.000Z',
        endsAt: '2026-12-18T12:00:00.000Z',
        source: 'manual',
      },
      now,
    );
    expect(res.state).toBe('full');
    expect(res.daysLeft).toBe(10);
  });

  it('returns grace within 7 days after expiry', () => {
    const res = getAccessState(
      {
        plan: 'trial',
        status: 'trial',
        startsAt: '2026-11-01T00:00:00.000Z',
        endsAt: '2026-12-05T12:00:00.000Z',
        source: 'manual',
      },
      now,
      7,
    );
    expect(res).toEqual({ state: 'grace', daysLeft: 0, graceDaysLeft: 4 });
  });

  it('returns read_only after grace period or when suspended', () => {
    expect(
      getAccessState(
        {
          plan: 'trial',
          status: 'trial',
          startsAt: '2026-10-01T00:00:00.000Z',
          endsAt: '2026-11-25T12:00:00.000Z',
          source: 'manual',
        },
        now,
        7,
      ),
    ).toEqual({ state: 'read_only', daysLeft: 0, graceDaysLeft: 0 });

    expect(
      getAccessState(
        {
          plan: 'one_time',
          status: 'suspended',
          startsAt: '2026-10-01T00:00:00.000Z',
          endsAt: null,
          source: 'manual',
        },
        now,
      ),
    ).toEqual({ state: 'read_only', daysLeft: 0, graceDaysLeft: 0 });
  });
});

