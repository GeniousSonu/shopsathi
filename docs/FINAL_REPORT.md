# Tillivo — Final Build & Verification Report

Date: 2026-12-07  
Scope: Milestones **M0 through M15** (v1 complete codebase)

---

## 1. What Was Built (Milestones M0–M15)

| Milestone                                    | Summary                                                                                                                                                                                                                                                              | Key Files                                                                                                                                                                                  |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **M0 Foundation**                            | `pnpm` monorepo, React 18 + Vite + TS strict, `DESIGN.md` CSS tokens, `vite-plugin-pwa`, self-hosted IBM Plex / Noto Indic fonts, 4-language `i18next` + CI key-coverage check, `@tillivo/shared` money & coin pure logic                                            | `packages/shared/src/{money,coins,schemas}.ts`, `apps/web/src/styles/tokens.css`, `.github/workflows/ci.yml`                                                                               |
| **M1 Auth & Org**                            | Supabase migrations + RLS (`organizations`, `profiles`, `businesses`, `memberships`, `categories`, `staff_pin_auth`, `recovery_codes`), 4 Edge Functions (`owner-signup`, `staff-create`, `staff-login` with 5-attempt lockout, `recovery-codes`), 4-step onboarding | `supabase/migrations/20261207000001_m1_auth_org.sql`, `apps/web/src/features/auth/*`                                                                                                       |
| **M2 Local DB & Sync**                       | Full PRD §7 Postgres schema + `variants_cashier` view + RLS, Dexie v3 schema, UUIDv7 + `{BIZ}-{DEV}-{SEQ}` bill numbering, outbox push/pull sync engine with backoff & needs-attention queue, persistent storage request                                             | `supabase/migrations/20261207000002_m2_full_schema.sql`, `apps/web/src/data/sync/syncEngine.ts`, `apps/web/src/features/sync/SyncStatusPage.tsx`                                           |
| **M3 Products & Scanner**                    | Categories CRUD, product/variant forms, scan-first quick add & bulk-add sizes, duplicate barcode protection, client-side image compression (≤100 KB), lazy-loaded `@zxing/browser` + native `BarcodeDetector` scanner                                                | `apps/web/src/data/repos/catalogRepo.ts`, `apps/web/src/device/{scanner,imageCompress}.ts`, `apps/web/src/features/items/*`                                                                |
| **M4 Stock**                                 | Append-only `stock_movements`, derived on-hand balance, purchase/damage/adjust flows, CSV opening stock import + template, low-stock alerts, stock count mode                                                                                                        | `apps/web/src/data/repos/stockRepo.ts`, `apps/web/src/features/stock/StockPage.tsx`                                                                                                        |
| **M5 Billing (POS)**                         | Domain `calculateBill` & payment validation, cart with scan-to-add, quick-sell tiles, qty steppers, discounts + offline manager PIN approval dialog, hold/resume (max 5), Cash/UPI QR/Credit/Split payments, atomic local save                                       | `packages/shared/src/billing.ts`, `apps/web/src/data/repos/billRepo.ts`, `apps/web/src/features/billing/BillPage.tsx`                                                                      |
| **M6 Receipt, Print, WhatsApp, Public Bill** | Receipt text & WhatsApp builders in 4 languages, Web Bluetooth ESC/POS + `GS v 0` bitmap raster fallback + PDF print, `shareBill()` via `wa.me`, `get_public_bill` RPC & `/b/:token` page                                                                            | `packages/shared/src/receipt.ts`, `supabase/migrations/20261207000003_m6_public_bill.sql`, `apps/web/src/device/{printer,whatsapp}.ts`, `apps/web/src/features/receipt/PublicBillPage.tsx` |
| **M7 Customers & Coins**                     | `+91` phone normalization, WhatsApp consent timestamp, cross-shop coin earn/redeem/overdraft ledger, 50-coin cap enforcement, owner coin adjustment, DPDP anonymization                                                                                              | `apps/web/src/data/repos/customerRepo.ts`, `apps/web/src/features/customers/*`                                                                                                             |
| **M8 Returns, Voids, Udhaar, Labels**        | Bill lookup, returns & voids with stock/coin/credit reversals (never deletes), udhaar payment recording & WhatsApp reminder, QR barcode label sheet                                                                                                                  | `apps/web/src/data/repos/returnRepo.ts`, `apps/web/src/features/returns/ReturnsPage.tsx`, `apps/web/src/features/labels/LabelsPage.tsx`                                                    |
| **M9 Staff & Permissions**                   | Staff management UI, role presets + discount limits, instant enable/disable, audit log activity view, UI + RLS gating (cashiers blocked from cost/profit/More/Staff)                                                                                                 | `apps/web/src/data/repos/staffRepo.ts`, `apps/web/src/features/staff/StaffPage.tsx`                                                                                                        |
| **M10 Multi-Business**                       | Add business with preloaded categories, 1-tap top-bar business switcher, per-business settings, JSON backup export, shared org customers & coins                                                                                                                     | `apps/web/src/data/repos/businessRepo.ts`, `apps/web/src/features/businesses/BusinessesPage.tsx`, `apps/web/src/features/settings/SettingsPage.tsx`                                        |
| **M11 Reports & Day Close**                  | Lazy-loaded offline reports (sales, cash/UPI/credit split, profit for permitted roles, top 5 items, stock value, low stock, all-business toggle), day close reconciliation, CSV & PDF export                                                                         | `apps/web/src/data/repos/reportsRepo.ts`, `apps/web/src/features/reports/ReportsPage.tsx`                                                                                                  |
| **M12 Full i18n Pass**                       | 100% key parity (`306/306` keys) across `en`, `hi`, `bn`, `or`, Indic `+2px` line-height bonus, 360px zero-overflow E2E verification                                                                                                                                 | `apps/web/src/locales/{en,hi,bn,or}.json`, `apps/web/e2e/m12-i18n.spec.ts`                                                                                                                 |
| **M13 Demo, Analytics, Ops**                 | One-tap `Try demo` (3 businesses, sample items/bills, 7-day auto-expiry, `Demo data` banner), `seed-demo` Edge Function, privacy-safe `observability.ts`, `DiagnosticsPage`, Cloudflare keep-alive Worker                                                            | `apps/web/src/data/repos/demoRepo.ts`, `apps/web/src/features/sync/DiagnosticsPage.tsx`, `infra/keepalive-worker/*`                                                                        |
| **M14 Visual Design Pass**                   | Verified strict compliance with `DESIGN.md` tokens, zero hardcoded hex colors/gradients/shadows, WCAG AA contrast, zero ESLint warnings                                                                                                                              | `apps/web/src/styles/tokens.css`                                                                                                                                                           |
| **M15 Pilot & Launch**                       | 2-minute demo script, `README.md`, privacy notice, and hardware/pilot checklist                                                                                                                                                                                      | `README.md`, `docs/DEMO_SCRIPT.md`, `docs/MANUAL_STEPS.md`                                                                                                                                 |

---

## 2. Verification Results (Clean Install & Full Suite)

- **Clean install:** `rm -rf node_modules ... && pnpm install --frozen-lockfile` — **PASS**
- **i18n coverage (`pnpm check:i18n`):** `306/306` keys (100%) in `hi`, `bn`, `or` — **PASS**
- **Lint & Format (`pnpm lint && pnpm format:check`):** 0 errors, 0 warnings — **PASS**
- **Typecheck (`pnpm typecheck`):** 0 errors (`@tillivo/shared` + `@tillivo/web`) — **PASS**
- **Unit tests (`pnpm test`):**
  - `@tillivo/shared`: 6 test files, **21 tests passed** (`money`, `coins`, `schemas`, `permissions`, `ids`, `billing`, `receipt`)
  - `@tillivo/web`: 9 test files, **10 tests passed** (`App`, `authRepo`, `syncEngine`, `catalogRepo`, `stockRepo`, `billRepo`, `printer`, `customerRepo`, `returnRepo`, `businessRepo`, `reportsRepo`, `demoRepo`)
- **Postgres RLS & RPC tests (`pnpm test:rls`):** Executed all 3 migrations against `postgres:16-alpine` in Docker; verified owner/cashier/outsider RLS isolation, `variants_cashier` omitting `cost_paise`, and `get_public_bill` RPC — **PASS**
- **Production build (`pnpm build`):** Initial JS `229.97 kB` gzipped (< 250 KB target), `ReportsPage` (`2.86 kB` gzipped) & `@zxing/browser` (`118.46 kB` gzipped) lazy-split, Workbox `sw.js` precaching 56 entries — **PASS**
- **Playwright E2E (`pnpm test:e2e`):** **11/11 specs passed** (`m0`, `m1`, `m3`, `m5`, `m7`, `m8`, `m9`, `m10`, `m11`, `m12-i18n`, `m13`) — **PASS**
- **Audits:** No `console.log`, no tracked `.env` files, no GPL/AGPL dependencies, no hardcoded colors/gradients in UI components.

---

## 3. Assumptions & Manual Verification Required

- **Open Questions (PRD §17):** All 10 defaults applied and logged in `MEMORY.md` (name `Tillivo`, 1 coin = ₹1, no expiry, earn on paid amount after discount, generic 58mm ESC/POS, manager PIN for below-min-price, no tax lines, AI Indic drafts marked `needs native review`, shop code + PIN staff login, public bill via token only).
- **Manual Steps (`docs/MANUAL_STEPS.md`):**
  1. Create Supabase Cloud project, disable email confirmation, push migrations, deploy Edge Functions.
  2. Connect Cloudflare Pages (`pnpm build` → `apps/web/dist`) + deploy `infra/keepalive-worker`.
  3. Test camera barcode scanning & Web Bluetooth 58mm thermal printing on uncle's Android phone.
  4. Native speaker review of `hi.json`, `bn.json`, `or.json`.
  5. GitHub push (`git push -u origin main`) with `GeniousSonu` credentials if `sahinur-islam` lacks repo write access.

## M16 Addendum — WhatsApp Automation & OTP (`@whiskeysockets/baileys@7.1.1`)

- **Architecture:** `apps/wa-gateway` (outbound-only Node 22 ESM service behind `WhatsAppTransport`), Supabase `wa_outbox` + `wa_sessions` + encrypted `wa_auth_state` (`AES-256-GCM`), Edge Functions `wa-otp-request`, `wa-otp-verify`, `owner-recovery-otp`, and PWA UI (`Settings > WhatsApp`, Done screen status chips, OTP redemption with automatic Manager PIN fallback, Customer detail status history, Owner dashboard health card).
- **Safety Limits & Risks:**
  - Uses unofficial `@whiskeysockets/baileys@7.1.1` (reverse-engineered; ban risk if abused; always use a dedicated shop SIM).
  - First 7 days warm-up cap: 50/day; steady-state caps: 60/hr, 300/day, campaigns 50/day (OFF by default, max 1/customer/week), 2–6s random send delay, circuit breaker pauses after 5 consecutive failures, instant kill switch, opt-out keywords (`STOP`, `BAND`, `बंद`, `থামুন`, `ବନ୍ଦ`) respected automatically.
  - Graceful fallback: whenever offline, gateway heartbeat is stale (>2 min), or number is not on WhatsApp, billing falls back to manual `wa.me` links and redemption falls back to Manager PIN.
- **Manual Steps:** See `docs/MANUAL_STEPS.md` Section 9 (generate `WA_AUTH_ENC_KEY` & `OTP_HMAC_SECRET`, run `apps/wa-gateway` via Docker/systemd, link shop number via pairing code, test real OTP delivery).

## Rebrand to Tillivo (2026-12-08)

- **What Changed:** Renamed all packages (`@tillivo/shared`, `@tillivo/web`, `@tillivo/wa-gateway`), UI/i18n strings (via `BRAND` + `{{brand}}` Latin-script interpolation), PWA manifest & `"T"` monogram icons, Dexie DB (`tillivo_local` with automatic legacy migration shim), Baileys browser label (`Tillivo`), Cloudflare/CI configs, GitHub repo (`GeniousSonu/tillivo`), and all documentation. Added `pnpm check:brand` guardrail.
- **What Is Manual:** Cloudflare Pages/Worker project rename (`tillivo.pages.dev`), Supabase Auth Site URL/redirect & display name, Edge Function redeploy, PostHog/Sentry project renames, and gateway host systemd/Docker rename (documented in `docs/MANUAL_STEPS.md` §10).
- **Risks:** Changing the `*.pages.dev` origin requires reinstalling any PWA installed on the old URL; existing linked WhatsApp devices keep their old browser label until relinked.
