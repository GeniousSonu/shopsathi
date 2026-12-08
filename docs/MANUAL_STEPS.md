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
