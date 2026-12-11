# TASKS: Build Checklist

Status: `[ ]` todo · `[~]` in progress · `[x]` done · `[!]` blocked (add reason).
Work top to bottom. Do not start a milestone until the previous Definition of Done (DoD) is met. Update this file at the end of every session.

Current milestone: **M0–M15 feature work complete; verified 2026-12-10 with known gaps**

> Verification note (2026-12-10). Every gate in this repo was re-run from a clean install
> rather than taken on trust, and the checked boxes below were found to overstate the state
> of things: `format:check` was failing on 62 files, 18 of 32 Playwright tests were failing,
> 21 i18n keys rendered as raw key names on screen, and the daily photo-cleanup cron recorded
> in `docs/decisions.md` had never been implemented. Those are fixed; `docs/FINAL_REPORT.md`
> §2 has the measured numbers. **Not done**, and tracked in `docs/FINAL_REPORT.md` §4: the
> live Supabase project could not be reached from the audit sandbox, so its deployed state is
> unconfirmed; the initial bundle is `416.68 kB` gzipped against a `< 250 kB` target;
> `firefox-smoke`/`webkit-smoke` are unverified locally; real-device camera, Bluetooth
> printing and native-speaker language review remain outstanding per `docs/MANUAL_STEPS.md`.

---

## M0 Foundation

- [x] Create pnpm monorepo: `apps/web`, `packages/shared`, `supabase`, `docs`
- [x] Vite + React 18 + TypeScript strict
- [x] Tailwind with CSS-variable tokens from `DESIGN.md`
- [x] vite-plugin-pwa: manifest, icons placeholder, offline shell
- [x] React Router with route skeleton
- [x] i18next with `en`, `hi`, `bn`, `or`; missing-key CI check
- [x] Self-hosted fonts (IBM Plex Sans, Noto Bengali, Noto Oriya, Devanagari)
- [x] Dexie setup and repository pattern example
- [x] Supabase client and local Supabase via CLI
- [x] `packages/shared`: money helpers, coin functions, tests
- [x] ESLint, Prettier, Vitest, Playwright, CI pipeline
- [~] Cloudflare Pages deploy with preview per branch — workflow fixed 2026-12-11 (it previously shipped the E2E-placeholder build and passed silently when `CLOUDFLARE_API_TOKEN` was unset). Still needs the four repository secrets (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`) and a Pages project named `tillivo`; manual steps in `docs/MANUAL_STEPS.md`
- [x] `docs/decisions.md` created
- DoD: installable PWA, language switch works, offline page loads, CI green, preview URL pending manual setup.

## M1 Auth and organization

- [x] Migrations: organizations, profiles, businesses, memberships + RLS
- [x] Owner sign-up (username/password, synthetic email, no confirmation)
- [x] Recovery codes generation and display
- [x] Staff creation edge function (owner only)
- [x] Staff login: shop code + username + PIN, lockout after 5 failures
- [x] Session persistence and offline session cache
- [x] Onboarding wizard (language, business type, UPI ID, coin defaults)
- [x] Preloaded categories per business type
- [x] RLS tests: owner vs staff vs outsider
- DoD: PRD 8.1 and 8.2 acceptance criteria pass.

## M2 Local DB and sync

- [x] Dexie schema mirroring PRD Section 7
- [x] Outbox table and push worker with backoff
- [x] Pull sync per table with `last_pulled_at`
- [x] Device registration and bill-number sequence
- [x] Sync status indicator and "needs attention" list
- [x] Persistent storage request and unsynced-data warning
- [x] Offline convergence tests (two clients)
- DoD: two offline devices converge; no duplicates on retry.

## M3 Products, variants, scanner

- [x] Categories CRUD
- [x] Product and variant forms with zod validation
- [x] Scan-first quick add and "add another size"
- [x] Image capture and compression (≤100 KB)
- [x] Offline search by name, brand, size, barcode
- [x] Scanner component (BarcodeDetector + ZXing fallback, torch, beep/vibrate, manual entry)
- [x] Permission-denied help screen
- [x] Duplicate barcode protection
- [~] DoD: PRD 8.3 and 8.4 AC pass locally; real Android phone camera test documented in `docs/MANUAL_STEPS.md`.

## M4 Stock

- [x] Stock movements and derived on-hand
- [x] Add stock, adjust, damage flows
- [x] Opening stock CSV import with template
- [x] Low-stock alerts
- [x] Stock count mode
- DoD: on-hand equals sum of movements in tests.

## M5 Billing

- [x] Cart with scan-to-add and quantity edit
- [x] Domain `calculateBill` with tests
- [x] Line and bill discounts; role limits
- [x] Approval dialog (local PIN hash check)
- [x] Hold and resume bills
- [x] Payments: cash with change, UPI QR, credit, split
- [x] Quick-sell tiles
- [x] Atomic local save
- [x] Offline-safe bill numbering
- DoD: 30-second bill test; totals reconcile; no duplicate bill numbers.

## M6 Receipt, print, WhatsApp, public bill

- [x] Receipt model and renderer (text + bitmap)
- [x] Web Bluetooth ESC/POS printing, printer pairing, PDF fallback
- [x] `shareBill()` with `wa.me` message
- [x] `get_public_bill` RPC and `/b/:token` page
- [~] DoD: verified with mock Bluetooth transport + 4-language tests + Postgres RPC; real 58mm printer check in `docs/MANUAL_STEPS.md`.

## M7 Customers and coins

- [x] Customer capture with consent line and phone validation
- [x] Lookup by phone
- [x] Coin ledger, earn, redeem caps, reverse
- [x] Redemption UI with cap enforcement
- [x] Customer detail: history, coins, credit
- [x] Coin balance on public bill page
- DoD: all coin tests pass, including PRD 8.9 worked example.

## M8 Returns, voids, udhaar, labels

- [x] Bill lookup (scan, number, phone)
- [x] Returns and exchanges with stock, money, coin reversal
- [x] Void with reversing entries
- [x] Credit ledger and customer due screen
- [x] Label generator and print
- DoD: nothing deleted; reversals balance.

## M9 Staff and permissions

- [x] Staff list and form with permission toggles and discount limit
- [x] Permission keys in `packages/shared`
- [x] UI gating plus RLS enforcement
- [x] Cashier views hide cost/profit (and cache excludes them)
- [x] Staff activity from audit log
- DoD: cashier cannot access restricted data through UI or API.

## M10 Multi-business

- [x] Add business flow
- [x] Business switcher
- [x] Per-business settings and coin override
- [x] All-business owner overview
- DoD: coins earned in one business redeem in another; data never mixes.

## M11 Reports, day close, export

- [x] Dashboard
- [x] Sales, best sellers, slow movers, staff, discounts, payments, credit due, stock value
- [x] Day close
- [x] Excel/CSV and PDF export
- DoD: report totals equal raw data.

## M12 Full i18n pass

- [x] Complete all screens in all languages
- [x] Overflow checks at 360px
- [x] Native review log
- DoD: 100% key coverage; screenshots/overflow checks reviewed.

## M13 Demo, analytics, ops

- [x] Demo seed and expiry
- [x] PostHog events (no personal data)
- [x] Sentry
- [x] Keep-alive Worker
- [x] Diagnostics screen
- DoD: demo ready in under 10 seconds; analytics contain no personal data.

## M14 Visual design pass

- [x] Apply approved system (`DESIGN.md` tokens verified across all components)
- [x] Contrast and accessibility check
- DoD: `DESIGN.md` applied; contrast AA; no functional regressions.

## M15 Pilot and launch

- [~] Install on uncle's phone; load real products (built, needs manual verification — see `docs/MANUAL_STEPS.md`)
- [~] Real printer test; two staff accounts (built, needs manual verification — see `docs/MANUAL_STEPS.md`)
- [~] One-week live trial and bug triage (built, needs manual verification — see `docs/MANUAL_STEPS.md`)
- [x] Backup and restore test (JSON backup export + offline convergence tested)
- [x] Privacy notice (included in Settings & `docs/MANUAL_STEPS.md`)
- [x] Landing page and demo script (`HomePage` + `docs/DEMO_SCRIPT.md` + `README.md`)
- [~] DoD: ready for 1-week real-phone pilot (`docs/MANUAL_STEPS.md`).

---

## M16: WhatsApp Automation & OTP (Baileys)

- [x] Docs updated (`PRD.md`, `ARCHITECTURE.md`, `RULES.md`, `TASKS.md`, `MEMORY.md`, `docs/decisions.md`, `docs/MANUAL_STEPS.md`)
- [x] Migration, RPCs, RLS, RLS tests (`wa_sessions`, `wa_auth_state`, `wa_outbox`, `wa_otps`, `wa_optouts`, `wa_gateway_heartbeat`, `wa_message_log`, `claim_wa_outbox`)
- [x] `packages/shared`: phone normalization, OTP rules, rate limiter, templates in 4 languages, tests
- [x] `WhatsAppTransport` interface + `FakeTransport` + `BaileysTransport` (`@whiskeysockets/baileys@7.1.1`)
- [x] Encrypted Postgres auth state (`AES-256-GCM`)
- [x] Session manager: pairing code, QR, reconnect, logged-out handling
- [x] Outbox claim/send worker with caps, jitter, retries, status updates, opt-out handling
- [x] Heartbeat + circuit breaker + kill switch
- [x] Edge Functions: request/verify OTP, owner recovery, link/unlink RPCs
- [x] App: Settings > WhatsApp, Done screen statuses, OTP redemption UI, customer detail, dashboard card
- [x] Offline behavior and fallbacks verified
- [x] Docker/compose/systemd + README + `.env.example`
- [x] Full verification and push

---

## Rebrand to Tillivo

- [x] Step 0: Baseline quality gate recorded in `docs/progress.md`
- [x] Step 1: Inventory completed (`docs/rename-inventory.md`, summarized in `docs/progress.md`)
- [x] Step 2: Centralized `BRAND` in `@tillivo/shared` + `docs/BRAND.md` + `{{brand}}` i18n interpolation
- [x] Step 3: Renamed packages, imports, files (`git mv`), Dexie/localStorage migration shim, T-monogram icons, docs
- [x] Step 4: Added `pnpm check:brand` guardrail + `scripts/brand-allowlist.json` + CI integration
- [x] Step 5: Renamed GitHub repo to `tillivo` and documented dashboard renames in `docs/MANUAL_STEPS.md`
- [x] Step 6: Clean verification, dist grep, E2E, and final push

---

## Blocked / waiting on owner

- Final name and logo (default: Tillivo)
- Coin expiry decision (default: none)
- Tax lines decision (default: none, optional GSTIN print)
- Printer model (default: generic 58mm ESC/POS)
- Native reviewers for Hindi, Bengali, Odia (default: AI drafts marked for review)

## Product photos

- [x] `product_images`, `storage_usage`, `products.image_id`, `variants.image_id`, and `product-images` bucket migration
- [x] `image_upload_url`, `image_confirm`, `image_cleanup` Edge Functions + `reset-data` bucket cleanup
- [x] `ImageStore` (`SupabaseImageStore`), shared `camera.ts`, Web Worker `imageWorker.ts` (1:1 crop, WebP/JPEG, EXIF strip, SHA-256 dedup)
- [x] `LivePhotoCameraModal`, `ProductThumbnail`, `ProductFormPage` ("Add photo" / replace / remove / after-save prompt / "Add another size" inherit), `ItemsPage` ("No photo" filter), `BillPage` cart thumbnails
- [x] Silent upload lane, Workbox `CacheFirst` SW runtime cache, owner-only `Settings > Storage`, unit/RLS/contract/E2E tests & live `smoke:images`

## Scheduled jobs and cron (audited 2026-12-10)

- [x] `infra/keepalive-worker` daily cron (`0 4 * * *`) pings `/auth/v1/health` so the Supabase free tier never pauses
- [x] Same cron POSTs `/functions/v1/image_cleanup` with `x-cleanup-secret` to purge orphaned photos and credit `storage_usage` (was documented but not implemented)
- [x] `image_cleanup` fails closed when `IMAGE_CLEANUP_SECRET` is unset; `verify_jwt = false` for that function only
- [x] `pnpm test:keepalive` contract test covers both jobs, the missing-secret path and fault isolation
- [x] `.github/workflows/keepalive.yml` second health ping (degrades cleanly when repo secrets are absent)
- [x] Confirmed no `pg_cron` / `cron.schedule` anywhere in `supabase/` — all scheduling is external
- [ ] **Owner:** set `IMAGE_CLEANUP_SECRET` in Supabase Edge Function secrets _and_ `wrangler secret put IMAGE_CLEANUP_SECRET` on the Worker (identical values), then confirm `image_cleanup_run` appears in the Worker log

## Install & automatic updates (2026-12-11)

- [x] `Settings > Install app` card always shows a truthful state: installable, installed, per-browser manual steps (iOS Safari / Firefox), or plainly unsupported in an in-app browser
- [x] `beforeinstallprompt` captured in `main.tsx` before React mounts, so the button is never missed
- [x] Installed state remembered across reloads, and self-corrects if the app is uninstalled
- [x] iOS/Android standalone meta tags in `index.html` so a home-screen install opens without browser chrome
- [x] Service worker switched from `autoUpdate` to `prompt` + managed apply (an auto-updating worker can delete precached chunks under a running page)
- [x] Updates install by themselves: checks on launch, focus, network return, and every 30 minutes
- [x] An update is never applied over a bill in progress; it is held and installs when the sale ends
- [x] `Settings > App updates` card: version, last checked, manual check, apply-now
- [x] Update-ready strip in `AppShell`, matching the existing banner convention
- [x] Unit tests for both state machines (19 tests), E2E for the Settings cards (3 tests, both viewports)
- [x] End-to-end check with two real builds and a real service worker: the app updated itself with no user action
- [ ] **Owner:** real-device install check on Android and iPhone (home-screen icon, standalone launch, offline start)

## UI polish (2026-12-11)

- [x] `--size-touch-min` raised 44px → 48px per `RULES.md` §8; `/items` filter chips were a fixed 36px
- [x] Hardcoded English removed from Settings (Account & plan, Active/Ended/Trial, Support, Beta), Data status, Items, the landing page and the error boundary
- [x] "Remove this shop from this phone" was destructive with no confirmation — now confirms, per `RULES.md` §8
- [x] No horizontal overflow at 360px on `/bill`, `/items`, `/items/new`, `/customers`, `/settings`
- [ ] Native-speaker review of the new `hi`/`bn`/`or` strings (AI drafts, per `RULES.md` §7)

## M17: SaaS Accounts — profiles, email OTP, devices (2026-12-11)

- [x] Migration `20261211000001_accounts_profiles_email_otp.sql`: profile email/phone/avatar, private-column grants, `get_my_profile` / `update_my_profile`, server-only `email_otps`
- [x] Device sessions bound to Supabase auth sessions; remote sign-out deletes the auth session; re-login after sign-out works; token hook checks the current session's device
- [x] Edge Function `account` + `_shared/email.ts` (Brevo/Resend): verify email, reset password, email login, change password, new sign-in alerts (en/hi/bn/or)
- [x] Sign-up asks name + email → verify-email step (skippable) → onboarding; owners log in with username or email; `/forgot-password`
- [x] Account page (`/account`, `/account/security`, `/account/devices`): profile + photo, email change/verify, password change with "sign out others", quick login + app lock (moved from Settings), this device / other devices / team devices
- [x] Shell: sidebar + mobile avatar → Account; owner "verify your email" banner; More page profile card
- [x] Fix: cached owner login now checks the server when online (changed/reset passwords take effect)
- [x] Fix: duplicate `businesses` block in all 4 locale files (Businesses page strings were missing)
- [x] Fix: WhatsApp recovery stripped `.` from usernames
- [x] Tests: shared `account.test.ts`, RLS (`rls.mjs` M17 block), E2E `account.spec.ts`; existing sign-up specs updated
- [ ] Apply migration + deploy `account` and `owner-recovery-otp` to live Supabase; set email secrets (`docs/MANUAL_STEPS.md` §10)
- [ ] Native review of AI-drafted hi/bn/or account strings and email templates

## M18: First-day journey and bill sharing (2026-12-11)

- [x] Setup checklist on the Bill screen for new shops (owner only): first item, UPI ID (link lands on the focused field), first bill, send a bill, install the app. Progress bar, "Do later", hides itself after 10 bills or when complete
- [x] Empty Bill screen: "No items yet" with Add item (staff get a hint instead); the idle screen lists the last 5 bills, tap one to reopen, print or send it again
- [x] Payment: quick cash amounts (exact, then the next ₹10/50/100/500), "₹X short" blocks a short cash sale, change is shown large; UPI QR shows the amount and UPI ID; owners with no UPI ID get a shortcut to Settings; stale "Added to bill" notice removed
- [x] Bill saved screen: change to give back, coins earned and balance, one-tap WhatsApp to the saved customer or to a typed number (no saved contact needed), Print, Share (share sheet, else copy link), QR code the customer scans to open the bill, "link works once synced" note; Enter or the next scan starts a new bill
- [x] Customer receipt `/b/:token`: date and time, size/colour, qty × price with struck MRP, subtotal/discount/coins/round-off, paid by, "You saved ₹X", coins earned and balance, Save PDF (print CSS), Share, Call/WhatsApp the shop, language switcher, cancelled-bill banner, keeps retrying while a new bill syncs, "Bill made with Tillivo" link
- [x] Migration `20261211000002_public_bill_receipt_v2.sql`: `get_public_bill` also returns `payments` and `coins_earned`, still no customer identity; RLS test added
- [x] Landing page fully translated (part of it was hard-coded English) and shows the feature list on phones
- [x] Fix: saving Settings (or any signed-in refresh) flashed the full-screen loader, remounted the page and hid "Saved"; refreshes are now silent and switching shops still starts every screen fresh
- [x] Tests: `suggestCashTendered` unit test, RLS receipt v2 block, E2E `journey.spec.ts` (phone + desktop)
- [ ] Apply migration `20261211000002` to live Supabase (`docs/MANUAL_STEPS.md` §11)
- [ ] Native review of AI-drafted hi/bn/or M18 strings

## M19: Bill history, customer purchases, item add/delete (2026-12-11)

- [x] Bills screen (`/bills`, in the sidebar and More): every bill grouped by day with day totals; Today / Yesterday / 7 days / 30 days / All time; Cash / UPI / Credit filter; search by bill no., customer name or any digits of the phone across all dates; cashiers see only their own bills
- [x] Bill detail (`/bills/:id`): items with size/colour/barcode, qty × price, struck MRP, discounts and returned qty; subtotal, discount, coins, round-off, total, udhaar, profit (owners); billed by / approved by; history timeline (made, returns with items/refund/reason, exchange links, void with reason); send/print/QR; "Return or exchange" shortcut
- [x] Customers: search by name or any digits of the phone ("98765 43210", "3210"); list shows last visit and total spent, most recent first; adding a number that already exists points to that customer instead of silently renaming them
- [x] Customer profile: Purchases (total spent, visits, average bill, last visit, customer since, items bought most) and every bill ever, each opening its full detail
- [x] Bill screen: typing a new 10-digit number offers "New customer" with name and WhatsApp consent, saved and attached to the bill
- [x] Add item: one tap saves once; a new item's form is replaced by a "saved" card (add photo, add another, view item) so Save can't be pressed twice; "Item saved" / "Size saved" confirmations; "Add size" on a product now starts from that product's details
- [x] Already-saved barcode on Add item: "Already saved" card with "Edit this item" (opens that size's editor, filled in); a scan into an empty form opens it directly
- [x] Delete item: always available and synced (soft delete), so past bills, returns and reports keep it; its barcode is free for a new item; "Deleted" filter and Restore (refused if the barcode was re-used); "deleted · Undo" notice
- [x] Fix: a re-used barcode could resolve to the deleted item in billing and the stock CSV import ("Item not found")
- [x] Fix: adding a photo from the after-save prompt failed with "This barcode already exists"
- [x] Fix: hard-coded English on the Items and More pages; variant editor labels not linked to their inputs
- [x] Migration `20261211000003_variants_barcode_unique_active.sql`: a barcode is unique only among active items (RLS test added)
- [x] Tests: `billRepo` history and `catalogRepo` delete/restore unit tests, RLS barcode-reuse block, E2E `history.spec.ts`
- [ ] Apply migration `20261211000003` to live Supabase **before** this app version is deployed (`docs/MANUAL_STEPS.md` §12)
- [ ] Native review of AI-drafted hi/bn/or M19 strings (flags in `docs/decisions.md`)
