export interface Env {
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
}

export default {
  async scheduled(_event: unknown, env: Env): Promise<void> {
    if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return;
    await fetch(`${env.SUPABASE_URL}/auth/v1/health`, {
      method: 'GET',
      headers: {
        apikey: env.SUPABASE_ANON_KEY,
      },
    });
  },
};
