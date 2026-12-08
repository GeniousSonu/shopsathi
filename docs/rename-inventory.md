# Rebrand Inventory: ShopSathi → Tillivo

1. **Workspace & Packages:**
   - `package.json` (`shopsathi` → `tillivo`, scripts `--filter @shopsathi/*` → `@tillivo/*`)
   - `packages/shared/package.json` (`@shopsathi/shared` → `@tillivo/shared`)
   - `apps/web/package.json` (`@shopsathi/web` → `@tillivo/web`, `@shopsathi/shared` → `@tillivo/shared`)
   - `apps/wa-gateway/package.json` (`@shopsathi/wa-gateway` → `@tillivo/wa-gateway`, `@shopsathi/shared` → `@tillivo/shared`)
   - `pnpm-lock.yaml` (regenerate via `pnpm install`)

2. **Source Imports & References:**
   - All `@shopsathi/shared` imports across `apps/web/src/**` and `apps/wa-gateway/src/**` → `@tillivo/shared`
   - `apps/web/src/lib/db.ts` (`shopsathi_local` → `tillivo_local` + one-time migration shim copying all tables + outbox)
   - `apps/web/src/i18n.ts` (`shopsathi_language` → `tillivo_language` + one-time localStorage key migration)
   - Export filenames: `shopsathi-opening-stock.csv`, `shopsathi-backup-*.json`, `shopsathi-sales-*.csv` → `tillivo-*`
   - `apps/web/src/features/receipt/PublicBillPage.tsx` & `BillPage.tsx` & `SettingsPage.tsx`: use `BRAND` and `getPublicBaseUrl()`
   - `apps/web/src/locales/{en,hi,bn,or}.json`: replace `ShopSathi` literals with `{{brand}}` interpolation (keep Latin `Tillivo` via `BRAND.name`)
   - `apps/web/index.html`, `apps/web/vite.config.ts` (manifest name, short_name, id, description, workbox cache prefix)
   - `apps/web/public/icons/*`: replace with "T" monogram SVG + PNG icons (192, 512, maskable) via `scripts/generate-icons.mjs`

3. **Gateway & Edge Functions:**
   - `apps/wa-gateway/shopsathi-wa-gateway.service` → `git mv` to `apps/wa-gateway/tillivo-wa-gateway.service`
   - `apps/wa-gateway/Dockerfile`, `README.md`, `src/transport/BaileysTransport.ts` (`Browsers.ubuntu(BRAND.name)`), `src/sessionManager.ts` (`BRAND.name`), `src/__tests__/gateway.test.ts`
   - `supabase/functions/wa-otp-request/index.ts`, `supabase/functions/owner-recovery-otp/index.ts`: `'ShopSathi'` → `'Tillivo'`
   - `supabase/migrations/00000000000000_init.sql`: allow-listed in `scripts/brand-allowlist.json` (applied migration, never edit)

4. **Infra, CI & Tests:**
   - `.github/workflows/ci.yml` (`projectName: tillivo`, `@tillivo/web`)
   - `infra/keepalive-worker/wrangler.toml` (`name = "tillivo-keepalive"`)
   - `.env.example` (add `VITE_PUBLIC_BASE_URL`)
   - `packages/shared/src/{money.ts,receipt.test.ts,__tests__/whatsapp.test.ts}`
   - `apps/web/src/App.test.tsx`, `apps/web/e2e/m0.spec.ts`, `apps/web/e2e/m1.spec.ts`, `supabase/tests/rls.mjs` (`tillivo_test` default DB name)

5. **Docs:**
   - `PRD.md`, `ARCHITECTURE.md`, `RULES.md`, `TASKS.md`, `MEMORY.md`, `DESIGN.md`, `README.md`, `docs/BRAND.md` (new), `docs/DEMO_SCRIPT.md`, `docs/FINAL_REPORT.md`, `docs/MANUAL_STEPS.md`, `docs/decisions.md`, `docs/progress.md`
