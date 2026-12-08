import { useEffect, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';

interface ShopRow {
  orgId: string;
  shopName: string;
  ownerUsername: string;
  createdAt: string;
  businessesCount: number;
  billsCount: number;
  lastActiveAt: string | null;
  subscription: {
    plan: string;
    status: string;
    ends_at: string | null;
    notes: string | null;
  } | null;
}

export function PlatformAdminPage() {
  const [authorized, setAuthorized] = useState<boolean | null>(null);
  const [shops, setShops] = useState<ShopRow[]>([]);
  const [busyOrg, setBusyOrg] = useState<string | null>(null);

  const loadShops = async () => {
    if (!isSupabaseConfigured || !supabase) {
      setAuthorized(false);
      return;
    }
    const { data, error } = await supabase.functions.invoke('grant-access', {
      body: { action: 'list_shops' },
    });
    if (error || !data?.shops) {
      setAuthorized(false);
      return;
    }
    setAuthorized(true);
    setShops(data.shops as ShopRow[]);
  };

  useEffect(() => {
    void loadShops();
  }, []);

  const runAction = async (
    orgId: string,
    action: 'grant_lifetime' | 'set_trial' | 'suspend' | 'reactivate',
    extra?: Record<string, unknown>,
  ) => {
    if (!supabase) return;
    setBusyOrg(orgId);
    try {
      await supabase.functions.invoke('grant-access', {
        body: { org_id: orgId, action, ...extra },
      });
      await loadShops();
    } finally {
      setBusyOrg(null);
    }
  };

  if (authorized === null) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-4 text-body text-ink-2">
        Loading...
      </div>
    );
  }

  // Invisible to non-admins (404-style)
  if (!authorized) {
    return (
      <div className="min-h-screen bg-canvas flex items-center justify-center p-4">
        <div className="rounded-lg border border-border bg-surface p-6 text-center space-y-2 max-w-[380px]">
          <h1 className="text-title text-ink">404</h1>
          <p className="text-label text-ink-2">Page not found.</p>
        </div>
      </div>
    );
  }

  return (
    <section className="mx-auto max-w-[1280px] p-4 md:p-6 space-y-4">
      <h1 className="text-title text-ink">Platform Admin</h1>

      <div className="overflow-x-auto rounded-lg border border-border bg-surface">
        <table className="w-full text-left text-label">
          <thead className="border-b border-border bg-surface-2 text-caption uppercase text-ink-2">
            <tr>
              <th className="px-4 py-3">Shop</th>
              <th className="px-4 py-3">Owner</th>
              <th className="px-4 py-3">Created</th>
              <th className="px-4 py-3">Shops</th>
              <th className="px-4 py-3">Bills</th>
              <th className="px-4 py-3">Last Active</th>
              <th className="px-4 py-3">Plan</th>
              <th className="px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {shops.map((s) => (
              <tr key={s.orgId}>
                <td className="px-4 py-3 font-medium text-ink">{s.shopName}</td>
                <td className="px-4 py-3 font-code text-ink-2">@{s.ownerUsername}</td>
                <td className="px-4 py-3 text-ink-2">{s.createdAt.slice(0, 10)}</td>
                <td className="px-4 py-3 tabular-nums">{s.businessesCount}</td>
                <td className="px-4 py-3 tabular-nums">{s.billsCount}</td>
                <td className="px-4 py-3 text-ink-2">
                  {s.lastActiveAt ? s.lastActiveAt.slice(0, 10) : '—'}
                </td>
                <td className="px-4 py-3">
                  <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-caption font-medium text-accent">
                    {s.subscription ? `${s.subscription.plan} (${s.subscription.status})` : 'trial'}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      disabled={busyOrg === s.orgId}
                      onClick={() => void runAction(s.orgId, 'grant_lifetime')}
                      className="rounded-sm bg-accent px-2.5 py-1 text-caption font-semibold text-on-accent"
                    >
                      Grant lifetime
                    </button>
                    <button
                      type="button"
                      disabled={busyOrg === s.orgId}
                      onClick={() => void runAction(s.orgId, 'set_trial')}
                      className="rounded-sm border border-border bg-surface px-2.5 py-1 text-caption text-ink"
                    >
                      +30d trial
                    </button>
                    <button
                      type="button"
                      disabled={busyOrg === s.orgId}
                      onClick={() =>
                        void runAction(
                          s.orgId,
                          s.subscription?.status === 'suspended' ? 'reactivate' : 'suspend',
                        )
                      }
                      className="rounded-sm border border-border bg-surface px-2.5 py-1 text-caption text-danger"
                    >
                      {s.subscription?.status === 'suspended' ? 'Reactivate' : 'Suspend'}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

