# Tillivo — Milestone Progress

## M0 — Foundation

Status: Complete (local verification green; Cloudflare Pages preview deploys on push to GitHub with `CLOUDFLARE_API_TOKEN` & `CLOUDFLARE_ACCOUNT_ID`)

- [x] Initialize git repository and monorepo folder layout (`/apps/web`, `/packages/shared`, `/supabase/migrations`, `/supabase/functions`, `/docs`)
- [x] Workspace root config (`package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, ESLint, Prettier)
- [x] `/packages/shared`: money, rounding, Indian phone normalization, and loyalty coin pure functions + 12 unit tests
- [x] `/apps/web`: React 18 + Vite + TS strict + Tailwind CSS with CSS-variable design tokens + React Router + `vite-plugin-pwa` + `i18next` (`en`, `hi`, `bn`, `or`) + Dexie + Supabase client
- [x] Language switcher + offline page + PWA manifest/icons
- [x] Vitest + Playwright + i18n key coverage check (`pnpm check:i18n`) + CI workflow (`.github/workflows/ci.yml`) + Cloudflare Pages `_redirects`

## M1 — Auth and organization

Status: Complete

- **Plan:** Add SQL migrations + RLS for organizations, profiles, businesses, memberships, categories, staff_pin_auth, recovery_codes; Edge Functions for owner-signup, staff-create, staff-login (with 5-attempt lockout), recovery-codes; AuthContext + Login/Signup/Onboarding UI with 4-language i18n; Postgres RLS + Vitest + Playwright tests.
- **Built:** `20261207000001_m1_auth_org.sql`, 4 Edge Functions, `packages/shared/src/permissions.ts` & `categories.ts`, `authRepo.ts`, `LoginPage.tsx`, `SignupPage.tsx`, `OnboardingPage.tsx`, `AppShell.tsx`.
- **Tests:** 16 shared unit tests, 2 web unit tests (`fake-indexeddb`), real Postgres RLS test (`pnpm test:rls`), Playwright `m1.spec.ts` passed.

## M2 — Local DB and sync

Status: Complete

- **Plan:** Expand SQL schema (`20261207000002_m2_full_schema.sql`) and Dexie schema to full PRD 7; build UUIDv7 & offline bill-number generator; implement outbox, push/pull sync engine with backoff and needs-attention handling, persistent storage request, and two-client convergence tests.
- **Built:** `20261207000002_m2_full_schema.sql` (all 12 domain tables + `variants_cashier` view + RLS), `packages/shared/src/ids.ts`, `apps/web/src/lib/db.ts` v3, `syncEngine.ts`, `supabaseTransport.ts`, `SyncStatusPage.tsx`, `AppShell.tsx` live sync badge.
- **Tests:** 18 shared unit tests, 4 web unit tests (including 2-client offline convergence & retry/error handling), Postgres RLS (`pnpm test:rls`), Playwright `m0` + `m1` passed.

## M3 — Products, variants, scanner

Status: Complete (real-phone camera check in `docs/MANUAL_STEPS.md`)

- **Plan:** Build `catalogRepo.ts` with categories CRUD, duplicate barcode protection, cashier `costPaise` stripping, and opening stock movements; build lazy-loaded `scanner.ts` (`BarcodeDetector` + `@zxing/browser`) and `imageCompress.ts` (<=100 KB); build `ItemsPage`, `ProductFormPage` (bulk-add sizes), and `BarcodeScannerModal` with 4-language i18n.
- **Tests:** `catalogRepo.test.ts` (duplicate barcode guard + cashier cost omission), Playwright `m3.spec.ts`, `pnpm check:i18n`, `pnpm build` (initial JS `187.46 kB` gzipped).

## M4 — Stock

Status: Complete

- **Plan:** Build `stockRepo.ts` (append-only `stock_movements`, derived on-hand, stock count adjustments, CSV import with template); build `StockPage.tsx` (low-stock filter, purchase/damage flows, CSV import/template, stock count mode) with 4-language i18n.
- **Tests:** `stockRepo.test.ts` (sum of movements across opening, purchase, damage, stock count, CSV import), full quality gate + E2E passed.

## M5 — Billing (POS)

Status: Complete

- **Plan:** Add domain `calculateBill`, `validatePaymentsTotal`, `buildUpiUri` in `packages/shared`; build `billRepo.ts` (atomic local save, offline PIN approval, hold/resume up to 5); build `BillPage.tsx` (scan-to-add, quick-sell tiles, qty steppers, discounts, approval dialog, Cash/UPI QR/Split payment, Done screen).
- **Tests:** `billing.test.ts`, `billRepo.test.ts`, Playwright `m5.spec.ts` (offline 30-second bill + hold/resume + split payment), initial JS `209.03 kB` gzipped.

## M6 — Receipt, print, WhatsApp, public bill

Status: Complete (real 58mm printer test in `docs/MANUAL_STEPS.md`)

- **Plan:** Add pure `formatReceiptTextLines` & `buildWhatsAppBillText` in `packages/shared`; add `get_public_bill` RPC migration; build `printer.ts` (ESC/POS text + `GS v 0` bitmap fallback + PDF fallback) and `whatsapp.ts` (`shareBill()`); build `PublicBillPage` (`/b/:token`) and wire Print/WhatsApp on Done screen.
- **Tests:** `receipt.test.ts` (all 4 languages), `printer.test.ts` (ESC/POS & raster bytes), Postgres `get_public_bill` RPC test, Playwright `m5.spec.ts` public bill verification.

## M7 — Customers and coins

Status: Complete

- **Plan:** Build `customerRepo.ts` (`+91` phone normalization, WhatsApp consent timestamp, coin balance/overdraft, credit due, DPDP anonymization); build `CustomersPage.tsx` and `CustomerDetailPage.tsx`; wire customer lookup, capped coin redemption, and credit payment into `BillPage.tsx`.
- **Tests:** `customerRepo.test.ts` (cross-shop earn/redeem + anonymize), Playwright `m7.spec.ts` (invalid phone guard, earn 10 coins, 51->10 cap clamp, public bill coin balance).

## M8 — Returns, voids, udhaar, labels

Status: Complete

- **Plan:** Build `returnRepo.ts` (bill lookup, returns with stock/coin/credit reversals, voids without deletion); build `ReturnsPage.tsx`, `LabelsPage.tsx` (QR labels + A4 print), and `MorePage.tsx` hub.
- **Tests:** `returnRepo.test.ts` (void reverses stock & coins without deleting bill), Playwright `m8.spec.ts` (return restocks item + QR label generation).

## M9 — Staff and permissions

Status: Complete

- **Plan:** Build `staffRepo.ts` (list, create, enable/disable, permissions update, PIN reset, audit log); build `StaffPage.tsx`; gate `/staff` and `/more` in `App.tsx` & `AppShell.tsx`.
- **Tests:** Playwright `m9.spec.ts` (owner creates cashier, cashier login via PIN, More/Staff blocked, 5-PIN lockout), Postgres RLS tests.

## M10 — Multi-business

Status: Complete

- **Plan:** Build `businessRepo.ts` (create business with preloaded categories, switch active business, update settings); build `BusinessesPage.tsx`, `SettingsPage.tsx` (business profile + JSON backup + privacy notice), and 1-tap switcher in `AppShell.tsx`.
- **Tests:** `businessRepo.test.ts` (catalog isolation across businesses), Playwright `m10.spec.ts` (add second business, isolated items, shared customer coins).

## M11 — Reports, day close, export

Status: Complete

- **Plan:** Build `reportsRepo.ts` (offline sales, cash/UPI/credit split, profit for permitted roles, top items, stock value, low stock, day close, UTF-8 BOM CSV export); build lazy-loaded `ReportsPage.tsx` with single/all-business toggle and PDF print.
- **Tests:** `reportsRepo.test.ts` (reconciliation & profit hiding), Playwright `m11.spec.ts` (reports + day close), initial JS `227.22 kB` gzipped.

## M12 — Full i18n pass

Status: Complete (native speaker review logged in `docs/MANUAL_STEPS.md`)

- **Plan:** Add Indic line-height bonus (`+2px`) in `index.css`; verify 100% key coverage across `en`, `hi`, `bn`, `or`; run 360px mobile viewport overflow E2E across all 4 languages.
- **Tests:** `pnpm check:i18n` (296/296 keys in `hi`, `bn`, `or`), Playwright `m12-i18n.spec.ts` (0 horizontal overflow on 360px across all 4 languages).

## M13 — Demo, analytics, ops

Status: Complete

- **Plan:** Build `demoRepo.ts` (3 businesses, sample items/customers/bills, 7-day auto-expiry), `seed-demo` Edge Function, privacy-safe `observability.ts`, `DiagnosticsPage.tsx`, and `infra/keepalive-worker`.
- **Tests:** `demoRepo.test.ts` (3 businesses + expiry), Playwright `m13.spec.ts` (demo ready in 1.3s with banner & populated reports).

## M14 — Visual design pass

Status: Complete (`DESIGN.md` applied per OVERRIDE #2)

- **Plan:** Audit all components/pages for strict adherence to `DESIGN.md` CSS-variable tokens, flat surfaces, 48px touch targets, WCAG AA contrast, and zero ESLint warnings.
- **Tests:** `CLEAN_DESIGN_AUDIT` (0 hardcoded colors/gradients/heavy shadows), `eslint .` 0 errors & 0 warnings.

## M15 — Pilot and launch

Status: Complete (hardware/live-pilot steps documented in `docs/MANUAL_STEPS.md`)

- **Plan:** Add `docs/DEMO_SCRIPT.md`, `README.md`, and mark real-phone/real-printer pilot tasks with exact manual verification steps.
- **Built:** `docs/DEMO_SCRIPT.md`, `README.md`, `docs/MANUAL_STEPS.md`, `TASKS.md` updated.

## Verification

- Clean install (`rm -rf node_modules && pnpm install --frozen-lockfile`): PASS
- `pnpm check:i18n` (306/306 keys across `hi`, `bn`, `or`): PASS
- `pnpm lint` & `pnpm format:check` & `pnpm typecheck`: PASS (0 errors, 0 warnings)
- `pnpm test`: 21 `@tillivo/shared` + 10 `@tillivo/web` unit tests PASS
- `pnpm test:rls`: Postgres 16 RLS & `get_public_bill` RPC tests PASS
- `pnpm build`: Initial JS `229.97 kB` gzipped (< 250 KB), PWA `sw.js` generated PASS
- `pnpm test:e2e`: 11/11 Playwright E2E specs PASS
- Audits (`console.log`, `.env`, licenses, `DESIGN.md` tokens): PASS
- Report written to `docs/FINAL_REPORT.md`.

## Milestone M16 — WhatsApp Automation & OTP (Baileys)

- **Built:**
  - Migration `20261207000004_m16_whatsapp_otp.sql` (`wa_sessions`, `wa_auth_state`, `wa_outbox`, `wa_otps`, `wa_optouts`, `wa_gateway_heartbeat`, `wa_message_log`, `wa_jid_cache`, `claim_wa_outbox`, `request_wa_link`, `unlink_wa_session`, `toggle_wa_kill_switch`, `update_wa_session_settings`, `get_wa_session_status`) applied to local Postgres and live Supabase (`lbjmacztqjsubvqxkont`).
  - `packages/shared`: `phone.ts`, `otp.ts`, `waSafety.ts`, `waTemplates.ts` (en/hi/bn/or, marked `needs native review`), 12 new unit tests.
  - `apps/wa-gateway`: Node 22 ESM service with pinned `@whiskeysockets/baileys@7.1.1`, `WhatsAppTransport` interface, `BaileysTransport` (v7 LID/PN + `makeCacheableSignalKeyStore` + `requestPairingCode` + `getMessage`), `FakeTransport`, AES-256-GCM Postgres auth state, `SessionManager`, `OutboxWorker` (jitter, caps, warm-up, circuit breaker, opt-out handling), 30s heartbeat, graceful `SIGTERM` shutdown, Dockerfile/compose/systemd.
  - Supabase Edge Functions: `wa-otp-request`, `wa-otp-verify`, `owner-recovery-otp` deployed and active.
  - `apps/web`: `whatsappRepo`, `WhatsAppSettingsCard`, `BillPage` Done status chips + OTP redemption UI with automatic Manager PIN fallback, `CustomerDetailPage` badges & status history, `ReportsPage` gateway health card, `LoginPage` owner password recovery, 100% i18n coverage (376 keys across en/hi/bn/or), Playwright E2E tests (`m16-whatsapp-otp.spec.ts`).
- **Gaps / Manual:** Real WhatsApp number pairing and live OTP phone delivery require deploying `apps/wa-gateway` with secrets (`docs/MANUAL_STEPS.md` §9).

## Rebrand baseline (2026-12-08)

- `pnpm install --frozen-lockfile`: passed
- `pnpm typecheck`: passed (`packages/shared`, `apps/wa-gateway`, `apps/web`)
- `pnpm lint`: passed (0 errors)
- `pnpm format:check`: 2 files (`DESIGN.md`, `docs/decisions.md` from prior DESIGN.md task)
- `pnpm test`: passed (`packages/shared` 33/33, `apps/wa-gateway` 3/3, `apps/web` 15/15)
- `pnpm test:rls`: passed (after starting `tillivo-pg` container)
- `pnpm check:i18n`: passed (`hi`, `bn`, `or` 377/377 keys)

## Rebrand to Tillivo Summary (2026-12-08)

- Centralized `BRAND` in `packages/shared/src/brand.ts` (`@tillivo/shared`) and added `docs/BRAND.md`.
- Renamed workspace packages (`@tillivo/shared`, `@tillivo/web`, `@tillivo/wa-gateway`), service unit (`tillivo-wa-gateway.service`), Wrangler worker (`tillivo-keepalive`), CI Pages target (`tillivo`), and regenerated `pnpm-lock.yaml`.
- Added `migrateLegacyLocalData()` Dexie + `localStorage` migration shim with unit test (`dbMigration.test.ts`) ensuring zero loss of unsynced outbox bills.
- Generated temporary `"T"` monogram SVG & PNG icons (`192`, `512`, `maskable`) via `scripts/generate-icons.mjs`.
- Added `pnpm check:brand` guardrail (`scripts/check-brand.mjs` + `scripts/brand-allowlist.json`) wired into CI.
- Renamed GitHub repository to `GeniousSonu/tillivo` and documented external dashboard renames in `docs/MANUAL_STEPS.md`.

## Auth Fix & Simplified Auth Flow (2026-12-08)

- **Confirmed Root Cause:** `authRepo.ownerLogin` and `authRepo.staffLogin` required a pre-existing row in local Dexie (`db.authAccounts`). On a fresh/incognito browser or cleared storage, `supabase.auth.signInWithPassword` (and `staff-login`) succeeded against Supabase, then immediately fell through and threw `auth.errors.invalidCredentials` / `auth.errors.invalidPin`. Additionally, `GET /auth/v1/settings` showed `mailer_autoconfirm: false` on the Supabase project, and username normalization was duplicated across client and Edge Functions.
- **Fixes Applied:**
  - Centralized `normalizeUsername`, `toAuthEmail`, `AUTH_EMAIL_DOMAIN = 'shop.local'`, and `mapAuthError` in `packages/shared/src/auth.ts` (and mirrored in `supabase/functions/_shared/auth.ts`).
  - Updated `owner-signup` (v4), `staff-create` (v2), and `staff-login` (v3) Edge Functions with `email_confirm: true`, shared normalization, atomic rollbacks, and full org/business/profile payload return on `staff-login`.
  - Updated `authRepo.ts` to hydrate `organizations`, `businesses`, `authAccounts`, and `sessions` from Supabase on new-device/incognito login, never claim wrong password when shop data is missing (`missingShopData`), require internet for sign-up and first-time device login, and auto-sign-in after `ownerSignUp`.
  - Simplified Welcome, Signup (3 fields, min 6 password, live username normalization), Login (unified Owner/Staff tabs, eye toggle, specific errors + Details code), 1-tap Onboarding, and non-blocking dismissible Recovery Banner on `/bill`.
- **Supabase Audit & Settings Verified:**
  - `GET https://lbjmacztqjsubvqxkont.supabase.co/auth/v1/settings`: `mailer_autoconfirm: false`, `external.email: true`, `disable_signup: false`. (`owner-signup` and `staff-create` bypass confirmation via `email_confirm: true`).
  - DB audit counts via `supabase_mcp`: `total_users: 3`, `unconfirmed_users: 0`, `users_without_profile: 0`, `ghost_orgs: 0`.
  - `pnpm check:env`: passed (`lbjmacztqjsubvqxkont`).

## Silent Sync & Access Control Baseline (2026-12-08)

- `pnpm check:i18n`: passed (`hi`, `bn`, `or` 398/398 keys)
- `pnpm check:brand`: passed (`206` tracked files clean)
- `pnpm check:env`: passed (`lbjmacztqjsubvqxkont`)
- `pnpm lint` & `pnpm -r typecheck`: passed
- `pnpm -r test`: passed (`packages/shared` 37, `apps/wa-gateway` 3, `apps/web` 16)

## 2026-12-08: Silent Sync, Safe Logout, Demo Removal, Access Control & Safe Reset

- **Demo Mode Removal:** Deleted `demoRepo.ts`, `demoRepo.test.ts`, `m13.spec.ts`, `supabase/functions/seed-demo/`, and `Try demo` button on `HomePage`. Added `BRAND.appStage = 'beta'` badge in Settings > About.
- **Database & Edge Functions:** Applied `20261208000002_sync_seq_access_wipe.sql` and `20261208000003_fix_sync_push_products_variants.sql` (`sync_seq`, `sync_push`, `sync_pull`, `platform_config`, `platform_admins`, `subscriptions`, `sync_can_write_org`). Redeployed `owner-signup` (v5) and `staff-create` (v3); deployed `grant-access` (v1) and `payment-webhook` (v1, 501 stub).
- **Frontend & CLI:** Implemented per-org Dexie DB (`tillivo_org_<orgId>` + `tillivo_meta`), `silentSync.ts`, clean top bar + >10s calm offline line, safe auto-flush logout / gentle offline confirm, `read_only` enforcement on `BillPage` and `ProductFormPage`, `/platform` admin page, `pnpm admin:*`, `pnpm admin:reset-data`, and `pnpm smoke:sync`.
- **Verification:**
  - `pnpm check:i18n`: 409/409 keys (100% `hi`, `bn`, `or`)
  - `pnpm check:brand`: passed (206 tracked files)
  - `pnpm check:env`: passed (`lbjmacztqjsubvqxkont`)
  - `pnpm lint`: 0 errors, 0 warnings
  - `pnpm typecheck`: passed across all workspaces
  - `pnpm test`: passed (`@tillivo/shared` 9 files / 41 tests; `wa-gateway` 1 file / 3 tests; `web` 13 files / 17 tests)
  - `pnpm build`: passed (`apps/web/dist` built cleanly)
  - Playwright E2E (`m1.spec.ts` + `sync-safety.spec.ts`): 5/5 passed in 13.8s (note: legacy `m3`/`m5`/`m7`–`m12`/`m16` specs still reference the pre-task-#9 4-step signup UI)
  - Live `pnpm smoke:sync`: PASS in 3926ms against `lbjmacztqjsubvqxkont`

## 2026-12-08: Sync Rejection Root-Cause Reproduction (`supabase/tests/repro_sync_errors.mjs`)

- **Baseline quality gate:** `check:i18n` (409/409), `check:brand` (216 files), `check:env` (`lbjmacztqjsubvqxkont`), `eslint`, `typecheck`, `pnpm test` (41+3+17 passed). `pnpm test:rls` failed on local Postgres (port 54329) due to missing `anon` role in test shim.
- **Root Cause 1 (`products` & `variants` RLS violation):** Client repos (`catalogRepo.ts`, etc.) enqueue `camelCase` Dexie objects (`businessId`, `productId`, `mrpPaise`, `pricePaise`, etc.) into `db.outbox`, and `silentSync.ts` sent `item.payload` raw to `public.sync_push` without converting to `snake_case` server columns. In `sync_push`, `(v_payload->>'business_id')::uuid` evaluated to `NULL`, so `WITH CHECK (can_biz_permission(business_id, 'can_edit_products'))` ran with `NULL` before `NOT NULL` constraints and failed with `42501: new row violates row-level security policy for table "products"` / `"variants"`.
- **Root Cause 2 (`stock_movements`: column `"kind"` does not exist):** `sync_push` in `20261208000002_sync_seq_access_wipe.sql` & `20261208000003_fix_sync_push_products_variants.sql` inserted `(kind, ref_type)` into `public.stock_movements`, whereas the real table columns (per `20261207000002_m2_full_schema.sql` and `PRD.md` §7) are `(reason, ref_id, note, created_by, device_id)`.
- **Additional drift identified:** `products` has `image_path` (client had `imageDataUrl` with no mapping), `variants` has `sku` (`NOT NULL`), `bills` has `cashier_id`/`approver_id`/`coin_earned`/`coin_redeemed`, etc. — requiring a single generated schema source of truth and `toServerRow(table, row)` mapper.
- **Permanent Fix & Verification (2026-12-08):**
  - Applied `20261208000004_central_rls_sync_v2.sql` and `20261208000005_devices_sync_seq.sql` to local Postgres and live Supabase (`lbjmacztqjsubvqxkont`).
  - Generated `packages/shared/src/database.types.ts` and `packages/shared/src/generatedSchema.ts` (`pnpm db:types`); added `toServerRow` / `fromServerRow` (`syncMapper.ts`) and Dexie v5 `kind -> reason` upgrade.
  - Added smart error classification (`classifySyncError`), parent-child hold, `schema_version` handshake, and auto-requeue (`silentSync.ts`, `SyncStatusPage.tsx`).
  - `pnpm audit:schema`: 15 synced tables verified across Postgres, `database.types.ts`, `generatedSchema`, and Dexie.
  - `pnpm test:rls:matrix`: 15 tables × 6 actors × 4 ops = 360 assertions passed.
  - `pnpm test:sync:contract`: 15 owner rows + cashier allow/deny + unknown-key drift counter verified.
  - `apps/web` unit tests include 3-row quarantine recovery verification (`quarantinedCount = 0`).
- **Product Photos (2026-12-08):**
  - Applied `20261208000006_product_images.sql` and deployed `image_upload_url`, `image_confirm`, `image_cleanup` Edge Functions on `lbjmacztqjsubvqxkont`.
  - Unit tests: `@tillivo/shared` (11 files / 48 tests), `apps/web` (14 files / 20 tests), `wa-gateway` (1 file / 3 tests).
  - DB & contract tests: `pnpm audit:schema` (16 tables), `pnpm test:rls`, `pnpm test:rls:matrix` (16 tables × 6 actors × 4 ops = 384 assertions), `pnpm test:sync:contract` (16 rows + cashier allow/deny + drift).
  - Playwright E2E (`product-photos.spec.ts` + `m1.spec.ts` + `sync-safety.spec.ts`): 7 passed in 13.1s (`live capture + retake + use photo + 360px layout` in 3.3s; `offline capture + thumbnail` in 1.4s).
  - Live `pnpm smoke:images`: PASS in 17230ms against `lbjmacztqjsubvqxkont` (signed URL + PUT + `image_confirm` + public CDN `200`).
- **Label Reader (2026-12-08):**
  - Added `packages/shared/src/labelParser.ts`, `labelColor.ts`, `data/brands.json`, `data/labelDictionaries.json` (53 tests passing across 12 files in `@tillivo/shared`).
  - Added `supabase/migrations/20261208000007_business_vocab.sql`, updated `generatedSchema.ts`, `database.types.ts`, `syncMapper.ts`, `rls-matrix.mjs`, `sync-contract.mjs`, Dexie v7 `businessVocab`, and `vocabRepo.ts`.
  - Built self-hosted OCR client (`apps/web/src/device/ocrClient.ts`, `ocrQuality.ts`), `LiveLabelCameraModal.tsx`, `ProductFormPage.tsx` (`Scan label`, `Suggested` tags, candidate chips, `Same model, new size`, `Clear suggestions`, dominant color chips), `ItemsPage.tsx` unknown-barcode prompt, `SettingsPage.tsx` toggles + `Reset learned words`, and 4-language i18n (`455/455` keys in `hi`, `bn`, `or`).
  - Verified `audit:schema` (17 tables), `test:rls`, `test:rls:matrix` (17 × 6 × 4 = 408 assertions), `test:sync:contract` (17 rows), `check:i18n`, `check:brand`, `check:env`, `lint`, `typecheck`, `build`, `test` (27 tests in `apps/web`), `bench:ocr --limit 60 --assert-floors`, and Playwright `e2e/label-reader.spec.ts` (2 passed in 3.2s).
- **Autonomous QA Pass (2026-12-09):**
  - Full `TEST_MATRIX.md` (`T-001`..`T-028`): 28/28 PASS.
  - Found 7 bugs (5 P1, 2 P2), fixed 6 (`BUG-001`..`BUG-005`, `BUG-007`), 1 `n/a` by design (`BUG-006`).
  - Final regression: `check:i18n`, `check:brand`, `check:env`, `lint`, `format:check`, `typecheck`, `build`, `test`, `audit:schema` (17 tables), `test:rls`, `test:rls:matrix` (408 assertions), `test:sync:contract`, `bench:ocr`, and Playwright E2E (25/25 passed in 35.8s).
- **Step 0 Baseline & Root Causes (2026-12-09):**
  - Baseline quality gate (`check:i18n`, `check:brand`, `check:env`, `lint`, `typecheck`, `test`): PASS (`14` test files / `66` tests in `@tillivo/shared`, `17` test files / `29` tests in `@tillivo/web`).
  - **Return Save silent failure root cause:** `ReturnsPage.tsx` `handleReturnAll` and `handleVoid` have no `try/catch`, no loading/pending state, and no error alert; any thrown error (e.g. `returns.errors.*`, Dexie error) becomes an unhandled promise rejection and leaves the UI unchanged. Additionally `returnRepo.processReturn` lacks proportional bill/coin discount allocation, partial line quantities, damaged stock movements, refund payment records, cashier PIN approval, and exchange support.
  - **Registration & onboarding duplicate root causes:** (a) `App.tsx` routes logged-in users on `/signup` unconditionally to `/onboarding` and `/onboarding` never checks `onboardingCompleted`; (b) `SignupPage.tsx` and `OnboardingPage.tsx` use `navigate(...)` without `{ replace: true }` and lack `idempotency_keys` / `onboarding_state` / `categories_seeded_at` server guards; (c) `businesses` lacks a unique `(org_id, normalized name)` constraint and `categories` lacks `sort_order`, `deleted_at`, and unique `(business_id, normalized name)`.
  - **Categories root cause:** `packages/shared/src/categories.ts` hardcodes English-only `PRELOADED_CATEGORIES`; no `Items > Categories` management UI or move-products-on-delete flow exists.
  - **Search root cause:** Billing/Items use plain `includes()` filtering with no Web Worker index, no Unicode tokenization, no colour aliases, and no grouped variant size chips.
  - **Product details root cause:** No dedicated Product detail screen exists with variants table, stock ledger, 30-day sales stats, price-change audit history, or deactivate/reactivate lifecycle.
