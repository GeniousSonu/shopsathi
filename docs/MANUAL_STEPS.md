# Manual Steps Required (Human Checklist)

These steps require external accounts, physical hardware, or native speakers that cannot be executed from this sandboxed environment.

## 1. GitHub Push (if needed)

If `git push` failed due to credential mismatch (`sahinur-islam` vs `GeniousSonu`):

1. Authenticate GitHub CLI or Git credential helper as `GeniousSonu` (`gh auth login`).
2. Run: `git push -u origin main`.

## 2. Supabase Project Setup (Dev & Prod)

1. Go to https://supabase.com and create a free-tier project (e.g. `shopsathi-prod`).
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
