export interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  /**
   * Shared secret for the `image_cleanup` Edge Function. Set it with
   * `wrangler secret put IMAGE_CLEANUP_SECRET` and keep it identical to the
   * Supabase Edge Function secret of the same name. When it is absent the
   * cleanup call is skipped and only the keep-alive ping runs.
   */
  IMAGE_CLEANUP_SECRET?: string;
}

interface StepResult {
  ok: boolean;
  status: number;
  skipped?: string;
}

async function pingSupabase(env: Env): Promise<StepResult> {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    console.warn(JSON.stringify({ event: 'keepalive_skipped', reason: 'missing_env' }));
    return { ok: false, status: 0, skipped: 'missing_env' };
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

/**
 * Purge orphaned product photos. `image_cleanup` deletes `orphaned` images older than
 * 7 days and incomplete `pending`/`rejected` rows older than 3 days, then credits the
 * freed bytes back to `storage_usage`. Without this call nothing ever reclaims that
 * space, so a shop that fills its quota can never upload another photo.
 */
async function runImageCleanup(env: Env): Promise<StepResult> {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    return { ok: false, status: 0, skipped: 'missing_env' };
  }
  if (!env.IMAGE_CLEANUP_SECRET) {
    console.warn(JSON.stringify({ event: 'image_cleanup_skipped', reason: 'missing_secret' }));
    return { ok: false, status: 0, skipped: 'missing_secret' };
  }

  const res = await fetch(`${env.SUPABASE_URL}/functions/v1/image_cleanup`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
      'x-cleanup-secret': env.IMAGE_CLEANUP_SECRET,
    },
    body: '{}',
  });

  // The response body carries only counts (deletedCount, orgsAdjusted), never paths,
  // org ids or any personal data, so it is safe to log.
  let summary: unknown = null;
  try {
    summary = await res.json();
  } catch {
    summary = null;
  }

  console.log(
    JSON.stringify({
      event: 'image_cleanup_run',
      ok: res.ok,
      status: res.status,
      summary,
      timestamp: new Date().toISOString(),
    }),
  );

  return { ok: res.ok, status: res.status };
}

/**
 * Run one step so a thrown network error is logged and contained. The two steps are
 * independent: a Supabase outage during the ping must not stop the cleanup from being
 * attempted, and a cleanup failure must not mask the ping result, because the ping is
 * what stops the Supabase free tier from pausing the project.
 */
async function safely(event: string, step: () => Promise<StepResult>): Promise<StepResult> {
  try {
    return await step();
  } catch (err) {
    console.error(
      JSON.stringify({
        event,
        message: err instanceof Error ? err.message : 'unknown',
      }),
    );
    return { ok: false, status: 0 };
  }
}

async function runScheduledTasks(
  env: Env,
): Promise<{ keepalive: StepResult; cleanup: StepResult }> {
  const keepalive = await safely('keepalive_error', () => pingSupabase(env));
  const cleanup = await safely('image_cleanup_error', () => runImageCleanup(env));
  return { keepalive, cleanup };
}

export default {
  async scheduled(_event: unknown, env: Env): Promise<void> {
    await runScheduledTasks(env);
  },

  async fetch(_request: Request, env: Env): Promise<Response> {
    const result = await runScheduledTasks(env);
    return new Response(JSON.stringify(result), {
      status: result.keepalive.ok ? 200 : 502,
      headers: { 'Content-Type': 'application/json' },
    });
  },
};
