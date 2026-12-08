import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return jsonResponse({ error: 'Unauthorized' }, 401);

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const callerClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: callerData } = await callerClient.auth.getUser();
    const callerId = callerData.user?.id;
    if (!callerId) return jsonResponse({ error: 'Unauthorized' }, 401);

    const { data: adminRow } = await admin
      .from('platform_admins')
      .select('user_id')
      .eq('user_id', callerId)
      .maybeSingle();
    if (!adminRow) return jsonResponse({ error: 'Not found' }, 404);

    const body = await req.json();
    const action = String(body.action ?? 'grant');

    if (action === 'list_shops') {
      const [
        { data: orgs },
        { data: subs },
        { data: businesses },
        { data: profiles },
        { data: bills },
      ] = await Promise.all([
        admin
          .from('organizations')
          .select('id, name, created_at, updated_at')
          .order('created_at', { ascending: false }),
        admin.from('subscriptions').select('*'),
        admin.from('businesses').select('id, org_id'),
        admin.from('profiles').select('org_id, username'),
        admin.from('bills').select('business_id, created_at'),
      ]);

      const subByOrg = new Map((subs ?? []).map((s) => [s.org_id, s]));
      const bizByOrg = new Map<string, string[]>();
      for (const b of businesses ?? []) {
        const list = bizByOrg.get(b.org_id) ?? [];
        list.push(b.id);
        bizByOrg.set(b.org_id, list);
      }
      const ownerByOrg = new Map<string, string>();
      for (const p of profiles ?? []) {
        if (!ownerByOrg.has(p.org_id)) ownerByOrg.set(p.org_id, p.username);
      }
      const billsByBiz = new Map<string, { count: number; lastAt: string | null }>();
      for (const bl of bills ?? []) {
        const prev = billsByBiz.get(bl.business_id) ?? { count: 0, lastAt: null };
        prev.count += 1;
        if (!prev.lastAt || bl.created_at > prev.lastAt) prev.lastAt = bl.created_at;
        billsByBiz.set(bl.business_id, prev);
      }

      const shops = (orgs ?? []).map((o) => {
        const bizIds = bizByOrg.get(o.id) ?? [];
        let billsCount = 0;
        let lastActiveAt: string | null = o.updated_at;
        for (const bid of bizIds) {
          const stats = billsByBiz.get(bid);
          if (stats) {
            billsCount += stats.count;
            if (stats.lastAt && (!lastActiveAt || stats.lastAt > lastActiveAt)) {
              lastActiveAt = stats.lastAt;
            }
          }
        }
        const sub = subByOrg.get(o.id);
        return {
          orgId: o.id,
          shopName: o.name,
          ownerUsername: ownerByOrg.get(o.id) ?? '—',
          createdAt: o.created_at,
          businessesCount: bizIds.length,
          billsCount,
          lastActiveAt,
          subscription: sub ?? null,
        };
      });

      return jsonResponse({ shops });
    }

    const orgId = String(body.org_id ?? '');
    if (!orgId) return jsonResponse({ error: 'org_id is required' }, 400);

    const now = new Date().toISOString();
    const patch: Record<string, unknown> = {
      org_id: orgId,
      granted_by: callerId,
      source: body.source === 'payment' ? 'payment' : 'manual',
      payment_ref: body.payment_ref ?? null,
      notes: body.notes ?? null,
      updated_at: now,
    };

    if (action === 'grant_lifetime') {
      patch.plan = 'one_time';
      patch.status = 'active';
      patch.ends_at = null;
    } else if (action === 'set_trial') {
      patch.plan = 'trial';
      patch.status = 'trial';
      patch.ends_at = body.ends_at ?? new Date(Date.now() + 30 * 86400_000).toISOString();
    } else if (action === 'suspend') {
      patch.plan = body.plan ?? 'trial';
      patch.status = 'suspended';
    } else if (action === 'reactivate') {
      patch.plan = body.plan ?? 'one_time';
      patch.status = 'active';
      if (body.ends_at !== undefined) patch.ends_at = body.ends_at;
    } else {
      patch.plan = body.plan ?? 'one_time';
      patch.status = body.status ?? 'active';
      patch.ends_at = body.ends_at ?? null;
    }

    const { data: sub, error: upErr } = await admin
      .from('subscriptions')
      .upsert(patch, { onConflict: 'org_id' })
      .select()
      .single();

    if (upErr) return jsonResponse({ error: upErr.message }, 500);

    await admin.from('audit_log').insert({
      org_id: orgId,
      actor_id: callerId,
      action: `subscription_${action}`,
      entity_type: 'subscriptions',
      entity_id: sub.id,
      meta: { plan: sub.plan, status: sub.status, ends_at: sub.ends_at },
    });

    return jsonResponse({ ok: true, subscription: sub });
  } catch (err) {
    return jsonResponse({ error: err instanceof Error ? err.message : 'Unexpected error' }, 500);
  }
});
