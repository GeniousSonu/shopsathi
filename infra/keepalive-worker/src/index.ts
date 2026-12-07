export interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
}

async function pingSupabase(env: Env): Promise<{ ok: boolean; status: number }> {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    console.warn(JSON.stringify({ event: 'keepalive_skipped', reason: 'missing_env' }));
    return { ok: false, status: 0 };
  }

  const res = await fetch(`${env.SUPABASE_URL}/auth/v1/health`, {
    method: 'GET',
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
    },
  });

  console.log(
    JSON.stringify({
      event: 'keepalive_ping',
      ok: res.ok,
      status: res.status,
      timestamp: new Date().toISOString(),
    }),
  );

  return { ok: res.ok, status: res.status };
}

export default {
  async scheduled(_event: unknown, env: Env): Promise<void> {
    await pingSupabase(env);
  },

  async fetch(_request: Request, env: Env): Promise<Response> {
    const result = await pingSupabase(env);
    return new Response(JSON.stringify(result), {
      status: result.ok ? 200 : 502,
      headers: { 'Content-Type': 'application/json' },
    });
  },
};
