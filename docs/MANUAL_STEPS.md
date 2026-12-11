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

## 10. SaaS Accounts — profiles, email OTP, devices (M17, Live Supabase)

1. **Apply migration:** `supabase/migrations/20261211000001_accounts_profiles_email_otp.sql` (`supabase db push`).
2. **Deploy Edge Functions:** `supabase functions deploy account` and redeploy `owner-recovery-otp` (username fix).
3. **Email provider (free):**
   - Brevo (no domain needed): create a free account → Senders → add and verify the address mail should come from → SMTP & API → create an API key.
   - Or Resend (needs a verified domain).
4. **Set Edge Function secrets:**
   ```bash
   supabase secrets set EMAIL_PROVIDER=brevo EMAIL_API_KEY=<key> EMAIL_FROM=<verified sender> EMAIL_FROM_NAME=Tillivo
   ```
   `OTP_HMAC_SECRET` (already used by WhatsApp OTP) also hashes email codes; set it if missing.
5. **Check:** sign up a test owner → verify email code arrives → sign out → "Forgot password?" → reset by code → sign in on a second browser → owner gets a "New sign-in" email → Account → Devices → sign the second browser out (it returns to the login screen within a minute).
6. **Optional:** enable the Custom Access Token Hook (`public.custom_access_token_hook`) — it now checks the device bound to the current auth session.

Until the secrets are set, sign-up still works: the verify step shows "Email isn't set up for this app yet" and can be skipped.

## 11. Customer receipt v2 (M18, Live Supabase)

1. **Apply migration:** `supabase/migrations/20261211000002_public_bill_receipt_v2.sql` (`supabase db push`). It only replaces the `get_public_bill` function; no table changes.
2. **Check:** make a bill for a saved customer → "View customer bill page" on another phone → the receipt shows "Paid by", "You earned N coins" and, when the MRP is above the price, "You saved".

Until it is applied the receipt page still works; it only hides the "Paid by" and coins-earned lines.

## 12. Item delete frees barcodes (M19, Live Supabase) — apply before deploying this app version

1. **Apply migration:** `supabase/migrations/20261211000003_variants_barcode_unique_active.sql` (`supabase db push`). It replaces the `variants (business_id, barcode)` unique key with a unique index on active items only. No data changes.
2. **Check:** delete an item, add a new item with the same barcode, let it sync → Settings → Data status shows nothing waiting or needing attention.

Without it, a new item that re-uses a deleted item's barcode stays on that phone: the server's old key rejects its sync.
