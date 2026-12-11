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

> **Re-verified end to end on 2026-12-10 by re-running every gate from a clean install.**
> The figures below replace an earlier version of this section whose numbers did not match
> reality: it claimed `format:check` passed (62 files were unformatted), `11/11` and later
> `25/25` E2E specs passing (18 of 32 were failing, because CI and local runs never created
> `apps/web/.env.local`, so the app built no Supabase client and login could never succeed),
> and a `229.97 kB` gzipped initial bundle (the real figure is ~`417 kB`). Every line below
> was produced by running the command named in it.

- **Clean install:** `pnpm install --frozen-lockfile` — **PASS** (753 packages)
- **i18n coverage (`pnpm check:i18n`):** `602/602` keys in `hi`, `bn`, `or`, and all `471`
  keys used in code are defined in `en.json` — **PASS**. The used-key scan is new: 21 keys
  were referenced in code but missing from `en.json`, so screens such as Businesses rendered
  the raw key text (`businesses.add`) to the user. `scripts/check-i18n.mjs` now fails on that.
- **Brand check (`pnpm check:brand`):** 327 files clean — **PASS**
- **Lint (`pnpm lint`):** 0 errors, 0 warnings — **PASS**
- **Format (`pnpm format:check`):** **PASS** (was failing on 62 files; `.prettierignore` was
  added so generated files such as `pnpm-lock.yaml` and `generatedSchema.ts` are left alone)
- **Typecheck (`pnpm typecheck`):** 0 errors — **PASS**
- **Unit tests (`pnpm test`):** 105 tests — **PASS**
  - `@tillivo/shared`: 16 files, 70 tests
  - `@tillivo/web`: 19 files, 32 tests
  - `@tillivo/wa-gateway`: 1 file, 3 tests
- **Schema audit (`pnpm audit:schema`):** 17 synced tables verified across Postgres,
  `database.types.ts`, `generatedSchema.ts` and Dexie — **PASS**
- **Postgres RLS (`pnpm test:rls`):** all 17 migrations replayed in order from scratch
  against real Postgres 16.15; M1 + M2 + M6 + M16 + session + passkey policies verified —
  **PASS**
- **RLS matrix (`pnpm test:rls:matrix`):** `17 tables × 6 actors × 4 ops = 408` assertions —
  **PASS**
- **Sync contract (`pnpm test:sync:contract`):** owner rows, cashier allow/deny, unknown-key
  drift — **PASS**
- **Keep-alive Worker (`pnpm test:keepalive`):** new contract test; verifies the cron pings
  Supabase **and** calls `image_cleanup` with the shared secret, and that either job failing
  never stops the other — **PASS**
- **Production build (`pnpm build`):** **PASS**. Initial JS is **`423.00 kB` gzipped**
  (`1,533 kB` raw), Workbox `sw.js` precaching 82 entries. This **misses the < 250 KB target**
  and is the largest known gap; see §4 below. (It was `416.68 kB` before the install and
  update surfaces were added on 2026-12-11.)
- **Playwright E2E (`pnpm test:e2e`):** **PASS**
  - `chromium` (Pixel 5, 360 px): **35/35**
  - `chromium-desktop` (1280×800): **35/35** — this project had never been run before 2026-12-10
  - `firefox-smoke` / `webkit-smoke`: **NOT RUN** in this session. Downloading the Firefox and
    WebKit builds is blocked by the sandbox network policy, so these two projects remain
    unverified. CI now installs all three browsers, so CI will cover them.
- **Audits:** No `console.log`, no tracked `.env` files, no GPL/AGPL dependencies, no
  hardcoded colors/gradients in UI components.

- **Service worker update flow (manual end-to-end check, 2026-12-11):** **PASS**. Two real
  builds were produced, the first served and allowed to take control of the page, the second
  then deployed over it. The running app detected the new version, applied it and reloaded
  itself onto the new bundle with no user action — verified by the main chunk's hash changing
  from `index-Bo9mxzoR.js` to `index-B7G-71UX.js` and by a value planted on `window` not
  surviving. The built `sw.js` was also checked directly: it carries the `SKIP_WAITING`
  message listener and no `clientsClaim`.

### What was broken and fixed during this verification

- `/items/new` overflowed horizontally at 360 px (layout was 388 px wide) because the
  Category `<select>` could not shrink beside the "+ Add" button. This is the most-used
  data-entry screen on a phone.
- "Log out everywhere" in Settings was a 17 px-high bare text link that wiped every device
  session with no confirmation, against `RULES.md` §8.
- The barcode scanner's lookup had no `catch`, so a failed lookup left it stuck on
  "Scanning..." for good with no way back.
- `PublicBillPage` accepted any truthy RPC payload, so a non-object response rendered an
  empty receipt instead of falling back to the local copy.
- Two sidebar section headers were hardcoded English.
- CI never created `apps/web/.env.local` and installed only Chromium, so the E2E job could
  not have passed as documented.

---

## 3. Assumptions & Manual Verification Required

- **Open Questions (PRD §17):** All 10 defaults applied and logged in `MEMORY.md` (name `Tillivo`, 1 coin = ₹1, no expiry, earn on paid amount after discount, generic 58mm ESC/POS, manager PIN for below-min-price, no tax lines, AI Indic drafts marked `needs native review`, shop code + PIN staff login, public bill via token only).
- **Manual Steps (`docs/MANUAL_STEPS.md`):**
  1. Create Supabase Cloud project, disable email confirmation, push migrations, deploy Edge Functions.
  2. Connect Cloudflare Pages (`pnpm build` → `apps/web/dist`) + deploy `infra/keepalive-worker`.
  3. Test camera barcode scanning & Web Bluetooth 58mm thermal printing on uncle's Android phone.
  4. Native speaker review of `hi.json`, `bn.json`, `or.json`.
  5. GitHub push (`git push -u origin main`) with `GeniousSonu` credentials if `sahinur-islam` lacks repo write access.

## 4. Known Gaps and What Could Not Be Verified Here (2026-12-10)

These are stated plainly rather than left implied. Nothing in this section is "done".

### Not verified: the live Supabase project

`supabase/config.toml` points at project `lbjmacztqjsubvqxkont`, and `docs/progress.md`
records migrations and Edge Functions being applied to it. **None of that could be confirmed
from this session.** The connected Supabase account exposes only one project
(`ynfmvdukocjnxcgrmnfh`, unrelated), and `lbjmacztqjsubvqxkont.supabase.co` is blocked by the
sandbox network policy. So the live database's actual schema, deployed function list and
secrets are **unknown** and must be checked by the owner against `docs/MANUAL_STEPS.md`.

What _is_ proven: all 17 migrations in `supabase/migrations` apply cleanly in order to an
empty Postgres 16 database, so the migration set itself is deployable.

Still owner actions, per `docs/MANUAL_STEPS.md`: applying `20261208000007` and
`20261209000001`–`20261209000005`, deploying the passkey Edge Functions, redeploying
`owner-signup`, setting `WEBAUTHN_RP_ID` / `WEBAUTHN_ORIGIN`, and setting
`IMAGE_CLEANUP_SECRET` on **both** Supabase and the keep-alive Worker.

### Scheduled jobs: audited, one was missing

- `infra/keepalive-worker` — Cloudflare Worker, cron now `0 4 * * *` (daily). It pings
  `/auth/v1/health` so the free tier does not pause the project, **and** (newly implemented)
  POSTs `/functions/v1/image_cleanup` with `x-cleanup-secret`.
  `docs/decisions.md` had recorded that daily cleanup call as a settled decision, but the
  Worker only ever pinged health — so orphaned product photos were never purged and
  `storage_usage` never decreased, meaning a shop that filled its 100 MB quota could never
  free it. `image_cleanup` would also have rejected the call with 401, since Supabase verifies
  JWTs by default; `supabase/config.toml` now sets `verify_jwt = false` for that one function
  and the function fails closed when its secret is unset. Covered by `pnpm test:keepalive`.
- `.github/workflows/keepalive.yml` — a second, independent health ping. Exits 0 with a
  message when the repo secrets are absent.
- **No `pg_cron` / `cron.schedule` is used anywhere in `supabase/`.** Nothing is scheduled
  inside Postgres; all scheduling is external, as above.

### Bundle size misses its target

`423.00 kB` gzipped against a `< 250 kB` target. The main chunk's largest contributors by
source size are `zod` (507 kB), `@supabase/auth-js` (428 kB), `react-router` (369 kB),
`dexie` (270 kB), `libphonenumber-js` (236 kB), `react-hook-form` (160 kB), `minisearch`
(76 kB) and `qrcode` (71 kB).

Route-level `React.lazy` splitting **was tried and deliberately reverted**: it cut the bundle
to `383 kB` gzipped but broke offline navigation, because a route chunk that was never
fetched cannot be fetched with no network. The offline specs (`sync-safety`,
`product-photos`) failed accordingly. For an offline-first app whose `RULES.md` requires
billing, scanning, stock and reports to work with no network, that is the wrong trade. Any
future attempt must precache every route chunk in the service worker first.

### Other open items

- `firefox-smoke` and `webkit-smoke` Playwright projects were never run here (browser
  downloads blocked). CI now installs all three engines.
- `tokens.css` sets `--size-touch-min: 44px` while `RULES.md` §8 requires 48 px. Left
  unchanged because it is a spec contradiction for the owner to settle, not a bug to guess at.
- The `hi`, `bn` and `or` strings added in this session are AI drafts and are logged as
  **needs native review** in `docs/decisions.md`.
- Real-device checks (camera, Web Bluetooth 58 mm printing, low-end Android memory) cannot
  run headless and remain outstanding per `docs/MANUAL_STEPS.md`.

---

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
