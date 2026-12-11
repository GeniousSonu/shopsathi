# Tillivo Operator & Admin Manual Steps

## 1. Environment Variables for CLI Scripts

Admin and reset CLI scripts require the Supabase **service role key** (never commit this key to git):

```bash
export SUPABASE_SERVICE_ROLE_KEY="<your-service-role-key>"
# Optionally set SUPABASE_URL (defaults to https://lbjmacztqjsubvqxkont.supabase.co)
```

## 2. Managing Platform Admins & Subscriptions

- **Promote an owner username to platform admin (unlocks `/platform`):**
  ```bash
  pnpm admin:make-admin <username>
  ```
- **List all shops and their subscription status:**
  ```bash
  pnpm admin:list
  ```
- **Grant or extend a shop's plan (by shop code or org UUID):**
  ```bash
  pnpm admin:grant <SHOP_CODE> --plan paid --days 365
  ```
- **Suspend a shop (switches app to read-only):**
  ```bash
  pnpm admin:suspend <SHOP_CODE>
  ```

## 3. Safe Test Data Wipe (Beta -> Production)

Always run a dry-run first to inspect counts:

```bash
pnpm admin:reset-data
```

To wipe all test organizations/shop data and bump `platform_config.data_epoch` (forcing stale phones to clear local IndexedDB instead of re-uploading old rows):

```bash
pnpm admin:reset-data --confirm lbjmacztqjsubvqxkont
```

## 4. Optional Supabase Edge Function Secrets & Frontend Env

- `DEFAULT_TRIAL_DAYS` (Edge Function env, defaults to `30`)
- `VITE_SUPPORT_CONTACT` (Frontend env, shown in the read-only plan-ended banner)
- `VITE_APP_STAGE` (`beta` | `live`, defaults to `beta`)

## 5. Strict Deployment Order

Always deploy in this order to avoid client/server schema drift:

1. Apply database migrations (`supabase db push`)
2. Deploy Supabase Edge Functions
3. Verify schema & sync contracts (`pnpm audit:schema && pnpm test:rls:matrix && pnpm test:sync:contract`)
4. Build and deploy `apps/web` to Cloudflare Pages (`pnpm build`)

## 6. Product Photos: Real-Device Checks & Cleanup Secret

- **The daily cleanup call is now implemented in `infra/keepalive-worker`** (it previously only pinged `/auth/v1/health`, so orphaned photos were never purged and `storage_usage` never went down). Two secrets must match for it to work:
  1. `supabase secrets set IMAGE_CLEANUP_SECRET=<random-value>` (Supabase Edge Function secret).
  2. `wrangler secret put IMAGE_CLEANUP_SECRET` in `infra/keepalive-worker` with the **same** value, alongside the Worker's `SUPABASE_URL` and `SUPABASE_ANON_KEY` vars.
     With the secret unset on the Worker the cron still pings Supabase and logs `image_cleanup_skipped`; with it unset on the function the function returns 500 and refuses to delete anything (it fails closed, because `supabase/config.toml` sets `verify_jwt = false` for this function so the cron can reach it). Verify the wiring with `pnpm test:keepalive`, and after deploying check the Worker log for `image_cleanup_run`.
- **The Worker now deploys from CI.** `.github/workflows/deploy-keepalive-worker.yml` runs on a push to `main` that touches `infra/keepalive-worker/**`, and can be run by hand from the Actions tab (**Deploy keepalive Worker** → **Run workflow**). It deploys the script and then sets the Worker's `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `IMAGE_CLEANUP_SECRET` from repository secrets, so step 2 above no longer has to be done from a laptop. It reuses `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY`; the only new repository secret needed is `IMAGE_CLEANUP_SECRET`, which must equal the Supabase one from step 1. The job fails and names any missing secret rather than deploying a Worker whose cleanup would silently skip.
- **Delete the stale pre-rebrand Worker.** The account still has a second keepalive Worker from before the rename (Cloudflare Worker id `48e3477cb8f2450f9e65e00e2cacefb0`, created 2026-12-07), still deployed and still on its own cron, running code that predates this repo. Two crons pinging the same project is harmless but confusing, and it will never run the cleanup. Delete it in the dashboard under **Workers & Pages** → that Worker → **Settings** → **Delete**. This is deliberately not automated: CI does not delete Cloudflare resources.
- Optional: set `IMAGE_QUOTA_BYTES_PER_ORG` (defaults to `104857600` = 100 MB).
- **Manual low-end Android phone checks (cannot run in headless CI):**
  1. Capture speed & UI responsiveness while opening the live camera and tapping "Use photo" (target < 500 ms to thumbnail).
  2. Torch toggle, front/back camera switch, and low-light capture quality.
  3. Repeated capture 50 times in a row to verify memory stability and track cleanup.
  4. Airplane-mode capture -> save product -> reconnect Wi-Fi/4G -> verify photo appears on a second phone without any sync/upload UI.

## Label Reader (Live Supabase Migration & Real Phone Checks)

- **Apply `20261208000007_business_vocab.sql` to live Supabase `lbjmacztqjsubvqxkont`:** `supabase_mcp` timed out during the automated run; run `supabase/migrations/20261208000007_business_vocab.sql` in the Supabase SQL Editor (or `supabase db push`) so `business_vocab` syncs across devices.
- **Manual low-end Android phone checks:**
  1. Point camera at real Indian shoe box labels (Bata, Campus, Sparx, Paragon, Relaxo, Woodland) and verify pre-fill speed and accuracy.
  2. Test dark/glossy labels with flash toggle and "Too dark" / "Glare" hints.
  3. Verify offline scanning in airplane mode after first login prefetch.

## 8. Persistent Sessions, Passkeys & Barcode Norm (Live Supabase)

- **Apply new migrations to live Supabase `lbjmacztqjsubvqxkont`:**
  1. `supabase/migrations/20261209000001_device_sessions.sql`
  2. `supabase/migrations/20261209000002_webauthn_passkeys.sql`
  3. `supabase/migrations/20261209000003_barcode_norm.sql`
- **Deploy Passkey Edge Functions:** `passkey_register_options`, `passkey_register_verify`, `passkey_login_options`, `passkey_login_verify`, `passkey_revoke`, and set `WEBAUTHN_RP_ID=tillivo.pages.dev` and `WEBAUTHN_ORIGIN=https://tillivo.pages.dev` in Supabase Edge Function secrets.
- **Supabase Auth Settings:** Enable Custom Access Token Hook (`public.custom_access_token_hook`) in Auth > Hooks if on a plan that supports it, and keep refresh token rotation enabled with a 60s reuse interval and JWT expiry of 3600s.
- **Custom Domain Note:** Passkeys are bound to `WEBAUTHN_RP_ID`. Moving from `tillivo.pages.dev` to a custom domain later requires updating `WEBAUTHN_RP_ID` / `WEBAUTHN_ORIGIN` and having users re-enable passkeys (password and staff PIN continue working without interruption).

## 9. Idempotent Onboarding, Dynamic Categories & Returns v3 (Live Supabase)

- **Apply new migrations to live Supabase `lbjmacztqjsubvqxkont`:**
  1. `supabase/migrations/20261209000004_idempotent_onboarding_and_categories.sql`
  2. `supabase/migrations/20261209000005_sync_push_v3_and_returns.sql`
- **Redeploy Edge Function:** `owner-signup` (adds `idempotency_keys` support).
- **Duplicate Audit:** Run `DATABASE_URL=<prod-db-url> pnpm audit:duplicates` (dry run first), then `pnpm audit:duplicates -- --fix` if empty duplicate businesses/categories are found.
