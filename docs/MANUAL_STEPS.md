# Manual Steps Required (Human Checklist)

These steps require external accounts, physical hardware, or native speakers that cannot be executed from this sandboxed environment.

## 1. GitHub Push (if needed)

If `git push` failed due to credential mismatch (`sahinur-islam` vs `GeniousSonu`):

1. Authenticate GitHub CLI or Git credential helper as `GeniousSonu` (`gh auth login`).
2. Run: `git push -u origin main`.

## 2. Supabase Project Setup (Dev & Prod)

1. Go to https://supabase.com and create a free-tier project (e.g. `tillivo-prod`).
2. In **Authentication → Providers → Email**: disable **Confirm email** (so synthetic `{username}@shop.local` accounts sign up immediately without email verification).
3. Link the local project and push migrations:
   ```bash
   npx supabase login
   npx supabase link --project-ref <YOUR_PROJECT_REF>
   npx supabase db push
   ```
4. Deploy Edge Functions and set secrets:
   ```bash
   npx supabase secrets set SUPABASE_SERVICE_ROLE_KEY=<SERVICE_KEY>
   npx supabase functions deploy owner-signup
   npx supabase functions deploy staff-create
   npx supabase functions deploy staff-login
   npx supabase functions deploy recovery-codes
   npx supabase functions deploy seed-demo
   ```

## 3. Cloudflare Pages & Keep-Alive Worker

1. Connect the GitHub repository to **Cloudflare Pages**:
   - Build command: `pnpm build`
   - Output directory: `apps/web/dist`
   - Environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, (optional) `VITE_POSTHOG_KEY`, `VITE_SENTRY_DSN`.
2. Add GitHub Actions secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` for automated CI deploys.
3. Deploy the keep-alive Worker in `infra/keepalive-worker`:
   ```bash
   cd infra/keepalive-worker
   npx wrangler secret put SUPABASE_URL
   npx wrangler secret put SUPABASE_ANON_KEY
   npx wrangler deploy
   ```

## 4. Physical Device & Printer Verification (M3, M5, M6, M15)

1. Open the deployed `*.pages.dev` URL in Chrome on a mid/low-range Android phone and tap **Install app** (Add to Home Screen).
2. Test camera barcode scanning on real shoe boxes (EAN-13 / Code 128) in portrait mode.
3. Pair a generic 58mm Bluetooth thermal printer in **Settings → Printer setup** and test printing in English, Hindi, Bengali, and Odia (verify bitmap fallback renders Bengali/Odia cleanly).
4. Test **Share on WhatsApp** (`wa.me`) on a real phone to confirm the bill summary and `/b/:token` link open cleanly in WhatsApp.
5. Run the 1-week pilot on uncle's phone with 2 staff accounts, real products, and daily backup export.

## 5. Native Language Review (M12)

Have native speakers review the AI-drafted translations in:

- `apps/web/src/locales/hi.json` (Hindi)
- `apps/web/src/locales/bn.json` (Bengali)
- `apps/web/src/locales/or.json` (Odia)
  Update `docs/decisions.md` once approved.

---

## 9. WhatsApp Gateway (`apps/wa-gateway`) — Deployment & Linking

> **License review notice:** `@whiskeysockets/baileys` is MIT, but its Signal protocol dependency (`libsignal`) is GPLv3. It is isolated in `apps/wa-gateway` (never bundled in `apps/web`). Review before commercial distribution.

1. **Generate secrets** (never commit them):
   ```bash
   # 32-byte base64 key for AES-256-GCM auth state encryption
   openssl rand -base64 32
   # 32-byte hex secret for OTP HMAC-SHA256
   openssl rand -hex 32
   ```
2. **Set Supabase Edge Function Secrets** (Supabase Dashboard → Edge Functions → Secrets):
   - `OTP_HMAC_SECRET` = `<your-hmac-secret>`
   - `WA_PLATFORM_SESSION_ENABLED` = `false` (set `true` only if you link a dedicated platform WhatsApp number for owner password recovery)
3. **Run the gateway** on an always-on machine (Oracle Cloud Always Free ARM VM, a spare PC/laptop, or an old Android phone with Termux):
   - Copy `apps/wa-gateway/.env.example` to `apps/wa-gateway/.env` and fill `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `WA_AUTH_ENC_KEY`, `OTP_HMAC_SECRET`, `GATEWAY_ID`.
   - Start with Docker (`docker compose up -d` in `apps/wa-gateway`) or systemd (`apps/wa-gateway/tillivo-wa-gateway.service`). No inbound firewall ports are needed.
4. **Link your shop's WhatsApp number** (use a **separate shop number**, not your personal primary number):
   - In the app: **Settings → WhatsApp → Link WhatsApp**.
   - Enter the 10-digit shop number and tap **Get Pairing Code**.
   - On the shop phone: **WhatsApp → Linked devices → Link a device → Link with phone number instead** and enter the 8-character code.
5. **Warm-up & safety**:
   - New sessions are automatically capped at **50 messages/day for the first 7 days**, then **60/hour and 300/day**.
   - If the number is logged out or banned: the app shows **Needs relink** or **Paused**, and billing/receipts automatically fall back to manual `wa.me` links and manager PIN approval.
   - To recover from a ban: unlink in Settings, appeal or switch to a fresh shop SIM, and link again.
6. **Switching to Official WhatsApp Business Cloud API later**:
   - Implement `WhatsAppTransport` in `apps/wa-gateway/src/transport/CloudApiTransport.ts` using Meta's Graph API, swap it in `apps/wa-gateway/src/index.ts`, and keep all Supabase tables, Edge Functions, templates, and PWA UI unchanged.

---

## 10. Post-Rebrand Manual Dashboard Renames (`Tillivo`)

The GitHub repository has already been renamed to `GeniousSonu/tillivo`. Complete these manual dashboard renames to finish aligning external services:

1. **Cloudflare Pages & Workers:**
   - **Pages:** In Cloudflare Dashboard → **Workers & Pages**, create or rename the Pages project to `tillivo` (target URL `https://tillivo.pages.dev`). Update `VITE_PUBLIC_BASE_URL=https://tillivo.pages.dev` in Pages environment variables.
   - **Important origin-change note:** Changing from `*.pages.dev` to `tillivo.pages.dev` changes the web origin. Any PWA installed on the old origin must be reinstalled, and IndexedDB/localStorage data on the old origin does not move automatically (there are no live users yet; if the old URL was shared, keep the old project up temporarily with a redirect notice).
   - **Keep-alive Worker:** Redeploy `infra/keepalive-worker` under `tillivo-keepalive` (`wrangler.toml` already updated).
2. **Supabase:**
   - **Project Settings → General:** Update display name to `tillivo-prod` (Project Reference ID stays unchanged).
   - **Authentication → URL Configuration:** Set **Site URL** to `https://tillivo.pages.dev` and add `https://tillivo.pages.dev/**` to **Redirect URLs** (and CORS allow-lists if configured).
   - **Edge Functions:** Redeploy `wa-otp-request` and `owner-recovery-otp` so OTP brand fallback uses `Tillivo`.
3. **PostHog & Sentry:**
   - Rename project display names to `Tillivo` in PostHog and Sentry dashboards.
4. **WhatsApp Gateway Host (`apps/wa-gateway`):**
   - Update systemd unit to `apps/wa-gateway/tillivo-wa-gateway.service` (`/opt/tillivo/apps/wa-gateway`) or rebuild Docker Compose.
   - **Linked-device label:** Existing linked WhatsApp devices keep their previous browser label until unlinked and relinked; new links automatically show `Tillivo`.
5. **Local Folder & Antigravity Workspace:**
   - Optionally rename the local folder `/home/dayshift/Pictures/bill` → `tillivo` and reopen it in Antigravity.

## 11. Auth Dashboard & Audit Script Checks

1. **Supabase Email Confirmation (Optional Belt-and-Braces):**
   - `owner-signup` and `staff-create` already set `email_confirm: true`, so users are never blocked. To also turn off confirmation in the dashboard:
   - **Supabase Dashboard → Authentication → Providers → Email →** turn OFF **Confirm email**.
2. **Auth Data Audit Script (`scripts/audit-auth.ts`):**
   - Audit only (prints counts, no PII): `SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npx tsx scripts/audit-auth.ts`
   - Confirm unconfirmed users & delete empty ghost orgs: `SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npx tsx scripts/audit-auth.ts --fix`
