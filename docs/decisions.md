# Tillivo — Decisions Log

## 2026-12-11 — Deploy pipeline corrected

- **Production rebuild before deploy:** the deploy step published `apps/web/dist` as built earlier in the same job, and that build used the E2E placeholder env (`mock-project.supabase.co`, `mock-anon-key-for-e2e`, `localhost:4173`). Vite inlines `VITE_*` at build time and Cloudflare Pages never rebuilds a direct-upload bundle, so those values would have been baked into the live site permanently — a shop app pointed at a mock backend, with every public bill link pointing at `localhost:4173`. The workflow now rebuilds from `secrets.VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` before deploying, and a guard greps `dist` for the placeholders and fails closed.
- **`VITE_PUBLIC_BASE_URL` left unset in production:** `getPublicBaseUrl()` falls back to `window.location.origin` when it is empty, which is correct on `tillivo.pages.dev` and on any custom domain added later. Hardcoding a URL would silently break the public bill link after a domain change.
- **Missing secrets now fail the job:** previously a missing `CLOUDFLARE_API_TOKEN` printed "Skipping Cloudflare Pages deploy" and the job passed, so a green `main` looked deployed when nothing had shipped. The step now errors and names the missing secrets.
- **Schema gate order:** the Postgres service container starts empty and `scripts/audit-schema.mjs` only reads the live schema, while `rls.mjs`, `rls-matrix.mjs` and `sync-contract.mjs` each apply `supabase/migrations` themselves. Running the audit first meant it compared the generated schema against an empty database and failed every column. The audit now runs after those three. It was left read-only on purpose: it takes `TEST_DATABASE_URL` and must stay safe to point at any database.

## 2026-12-07 — M0 Foundation

- **Monorepo:** `pnpm` workspace with `/apps/web` and `/packages/shared`, plus `/supabase/migrations`, `/supabase/functions`, and `/docs` per PRD 6.5.
- **TypeScript:** Strict mode (`strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitOverride: true`). No `any` without explanatory comment.
- **Money & Coins:** All money represented as integer paise (`₹1 = 100 paise`). All money, rounding, and coin calculations live exclusively in `/packages/shared` as pure functions.
- **UI & Design Tokens:** Tailwind CSS with CSS custom properties from `DESIGN.md` (`--color-canvas`, `--color-ink`, `--color-accent`, etc.) from day one.
- **i18n:** `i18next` + `react-i18next` with `en`, `hi`, `bn`, `or` JSON files in `/apps/web/src/locales/{lang}.json`. AI-drafted `hi`, `bn`, `or` translations are marked `needs native review` until approved by native speakers (PRD 12).
- **Offline / PWA:** `vite-plugin-pwa` with Workbox `generateSW` strategy precaching app shell, locale files, self-hosted fonts, and offline fallback route `/offline`.
- **Hosting / CI:** GitHub Actions workflow for lint, typecheck, unit tests, i18n key coverage check, and Cloudflare Pages deploy.

## 2026-12-07 — M3 Dependencies & Scanner

- **Barcode Scanning:** `@zxing/browser` (Apache-2.0 license, lazy-loaded via dynamic `import()` only when native `BarcodeDetector` is unavailable) so initial billing bundle stays under 250 KB gzipped.
- **Fonts:** `@fontsource/ibm-plex-sans`, `@fontsource/ibm-plex-sans-devanagari`, `@fontsource/noto-sans-bengali`, `@fontsource/noto-sans-oriya` (SIL Open Font License 1.1, self-hosted, precached for offline).

## 2026-12-07 — M16 WhatsApp Automation & OTP (Baileys)

- **Baileys Package & Version:** Pinned exact version `@whiskeysockets/baileys@7.1.1` (no `^` or `~`) in `apps/wa-gateway`. Uses v7 ESM-only API (`makeWASocket`, `makeCacheableSignalKeyStore`, `requestPairingCode`, `lidMapping`, `BufferJSON`).
- **License exception: Baileys:** `@whiskeysockets/baileys` is MIT, while its Signal protocol dependency (`libsignal`) is GPLv3. Approved as a one-time exception for the server-side `apps/wa-gateway` service only; never bundled into `apps/web`. Flagged in `docs/MANUAL_STEPS.md` for owner review.
- **Additional Gateway Dependencies:** `pino` (MIT), `@hapi/boom` (BSD-3-Clause), `libphonenumber-js` (MIT), `zod` (MIT), `@supabase/supabase-js` (MIT).
- **Transport Abstraction:** All gateway business logic depends only on `WhatsAppTransport` (`BaileysTransport` for production, `FakeTransport` for tests), enabling future migration to the official WhatsApp Business Cloud API.
- **M16 Templates (`en`, `hi`, `bn`, `or`):** AI-drafted WhatsApp OTP, bill, coin update, due reminder, owner alert, daily summary, campaign, and opt-out confirmation templates marked `needs native review`.

## 2026-12-07 — Design System Specification (`DESIGN.md`)

- **Two Flat Directions Defined:** Direction A ("Bazaar Teal", `#0F766E` primary — **recommended**) and Direction B ("Ink and Vermilion", `#C2410C` primary), both strictly flat with WCAG AA contrast (≥ 5.18:1 text, ≥ 4.76:1 UI boundaries).
- **Typography Decision:** Recommended free stack **Inter** (Latin + `₹` + `tnum`/`lnum`) + **Anek Devanagari / Anek Bangla / Anek Odia** (with Noto Sans fallback), ~455 KB total WOFF2 precached payload. Paid alternative (**Suisse Int'l** / **Graphik**) documented with private-repo / build-time injection safeguard.
- **OWNER TO CONFIRM:**
  1. Final colour direction (Direction A "Bazaar Teal" vs Direction B "Ink and Vermilion").
  2. Font choice (free Inter + Anek vs licensed Suisse Int'l / Graphik WOFF2 files + PWA embedding licence confirmation).
  3. Whether a licensed Indic UI family exists or Anek + Noto is final.
  4. Final product name/logo, native-script reviewers (`hi`/`bn`/`or`), and target 58mm/80mm printer model.

## 2026-12-08 — Rebrand to Tillivo

- **Final Brand:** Renamed project from working name to **Tillivo** (`NEW_NAME = Tillivo`, `NEW_SLUG = tillivo`, `NEW_CONST = TILLIVO`).
- **Centralization:** Created `packages/shared/src/brand.ts` (`BRAND`, `getPublicBaseUrl`) and `docs/BRAND.md`. All UI/i18n strings use `BRAND.name` or `{{brand}}` interpolation in Latin script (never transliterated).
- **Local Data Safety:** Renamed Dexie DB to `tillivo_local` and `localStorage` language key to `tillivo_language`, with `migrateLegacyLocalData()` copying all tables including unsynced outbox rows and verifying counts before deleting the legacy DB.
- **Unchanged by Rule:** Applied SQL migrations (`00000000000000_init.sql` allow-listed in `scripts/brand-allowlist.json`), `@shop.local` synthetic login domain, and neutral default coin name (`Coins`).

## 2026-12-08 — Simplified Auth & Incognito Hydration

- **Single Normalization Source:** Standardized username rules (`NFKC -> trim -> lowercase -> [a-z0-9._]`, 3–20 chars) and `AUTH_EMAIL_DOMAIN = 'shop.local'` in `packages/shared/src/auth.ts` and `supabase/functions/_shared/auth.ts`.
- **Server-Only Sign-up & Email Confirm Bypass:** Owner sign-up and staff creation always run via Edge Functions using `admin.auth.admin.createUser({ email_confirm: true })` so dashboard `mailer_autoconfirm` cannot block login.
- **Simplified First-Run Flow:** Reduced sign-up to 3 fields (Shop name, Username, Password min 6) with immediate auto-login, 1-tap business-type onboarding, and a non-blocking dismissible recovery code banner on `/bill`.

## 2026-12-08: Silent Sync, Safe Logout, Demo Removal, Access Control & Data Wipe

- **Silent Sync (`apps/web/src/data/sync/silentSync.ts`):** Removed all top-bar sync pills, manual Sync buttons, and pending badges from main screens. Sync runs automatically via Web Locks (`tillivo-sync-leader`), `BroadcastChannel('tillivo-auth-sync')`, `sync_push(jsonb)` + `sync_pull(jsonb, integer)` keyset RPCs on `sync_seq`, Realtime subscription + 30s polling fallback, and Background Sync. Only a calm offline line appears after >10s offline, and owner-only Settings > Data status (`/sync`) shows diagnostics + quarantine retries.
- **Per-Org IndexedDB & Safe Logout (`apps/web/src/lib/db.ts`, `authRepo.ts`):** Split `tillivo_meta` (session, sync_meta, access cache) from `tillivo_org_<orgId>` so switching users/shops on one phone never leaks or corrupts data. Online logout auto-flushes outbox up to 8s; offline logout uses a gentle non-blocking confirm dialog and preserves local org data.
- **Demo Mode Removed & Stage Badge (`packages/shared/src/brand.ts`):** Deleted `demoRepo`, `seed-demo`, `Try demo` button, and `m13.spec.ts`. Added `BRAND.appStage = 'beta'` shown in Settings > About.
- **Access Control Foundation (`packages/shared/src/access.ts`, `subscriptions`, `platform_admins`):** Added 30-day `trial` on `owner-signup`, 7-day `grace` period, and `read_only` mode when expired/suspended (blocks new bills & item edits while keeping view/print/export working). Added `grant-access` Edge Function, `payment-webhook` 501 stub, `/platform` admin page, and `pnpm admin:*` CLI scripts.
- **Safe Data Wipe (`platform_config`):** Added `data_epoch` + `reset_local` check during sync/boot and `pnpm admin:reset-data` (dry-run by default, requires `--confirm <project-ref>`) so stale devices discard old IndexedDB data instead of resurrecting wiped rows.

## 2026-12-08: Schema Source of Truth, Centralized RLS & Smart Quarantine

- **Schema Source of Truth (`packages/shared/src/database.types.ts`, `generatedSchema.ts`, `syncMapper.ts`):** Added `pnpm db:types` and `pnpm audit:schema`. `silentSync` now transforms every outbox row with `toServerRow(table, row)` (camelCase -> snake_case, legacy `kind -> reason`, `imageDataUrl -> image_path`, strips local-only/extra keys). Dexie v5 upgrades legacy `stockMovements`, `outbox`, and `quarantine` `kind` fields to `reason`.
- **Centralized RLS & `sync_push` / `sync_pull` v2 (`20261208000004` + `20261208000005`):** Rewrote all 15 synced table policies to use indexed `SECURITY DEFINER` helpers (`is_org_member`, `is_org_owner`, `has_business_access`, `has_permission`), added `sync_verify_parent_tenant` triggers, added `schema_version` handshake and `sync_drift_counters` for unknown keys, and added `sync_seq` to `devices`.
- **Smart Quarantine:** `classifySyncError` keeps environment/schema (`42703`, `42P01`, `401`, `5xx`, timeouts) and owner/manager `42501` errors queued instead of quarantining, holds child rows when a parent fails, and auto-requeues quarantined rows once when `CLIENT_SCHEMA_VERSION` / app version changes.

## 2026-12-08: Product Photos (Supabase Storage behind `ImageStore`)

- **Storage Provider:** Chose Supabase Storage (`product-images` bucket) behind `ImageStore` (`SupabaseImageStore`). No Cloudinary or third-party image CDN is used; all cropping/resizing/EXIF-stripping runs client-side in a Web Worker. Documented how to swap in Cloudflare R2 or Cloudinary later in `ARCHITECTURE.md` §9.
- **Public-Read Bucket Trade-off:** `product-images` is public-read with unguessable `{org_id}/{business_id}/products/{image_id}.webp` UUID paths, zero listing policies, and zero client write policies (all uploads use short-lived signed URLs from `image_upload_url` + verification in `image_confirm`). This enables fast CDN and Workbox `CacheFirst` offline caching without signed-read churn.
- **Cleanup Schedule:** `image_cleanup` Edge Function runs daily (invoked by the Cloudflare keep-alive Worker with `x-cleanup-secret`) to purge `orphaned` images (>7 days) and incomplete `pending`/`rejected` rows (>3 days) that are not referenced by any product or variant. **(Implemented 2026-12-10 — see the entry of that date. This decision was recorded on 2026-12-08 but the Worker only ever pinged `/auth/v1/health`, so no cleanup ever ran.)**

## 2026-12-08: On-Device Label Reader (`tesseract.js` + `parseLabel` + `business_vocab`)

- **100% On-Device OCR:** Chose `tesseract.js@7.0.0` (Apache-2.0) + `tesseract.js-core@7.0.0` (Apache-2.0) + `@tesseract.js-data/eng@1.0.0` (MIT), with worker, all WASM core variants (`relaxedsimd-lstm`, `simd-lstm`, `lstm`, `simd`, base), and `eng.traineddata.gz` self-hosted under `/ocr/` and cached via Workbox `CacheFirst` (`tillivo-ocr-assets`). Zero images, OCR text, or parsed values ever leave the device.
- **Benchmark Justification:** 60-fixture synthetic benchmark (`pnpm bench:ocr --limit 60 --assert-floors`) measured `brand: 100%`, `name: 100%`, `color: 95%`, `size: 98%`, `mrpPaise: 98%`, `barcode: 93%`, `p50: 113 ms`, `p95: 194 ms`, `peakRssMb: 242 MB`, `assetDownloadMb: 6.3 MB`.
- **Non-Destructive UX & Learned Vocab:** Suggestions never auto-save and never overwrite user-typed fields. `business_vocab` syncs learned brand/model/category/color terms per business via `sync_push`/`sync_pull` with `can_edit_products` RLS, while local telemetry stores only aggregate, value-free counts.

## 2026-12-09: Persistent Sessions (7/15d), Passkeys & Supermarket-Grade Scanner

- **Single-Flight Auth & IndexedDB Storage (`apps/web/src/lib/supabase.ts`):** Root cause of the 1-minute logout was concurrent `refreshSession()` calls in `silentSync` racing with `autoRefreshToken` and multi-tab refresh, triggering refresh-token reuse revocation on `localStorage`-only storage. Fixed with `idbAuthStorage` (IndexedDB + `localStorage` mirror), `navigator.locks` single-flight `refreshSessionSingleFlight()`, proactive refresh 5 min before JWT expiry, transient-error guard (never signs out on network/5xx), and `device_sessions` sliding-window enforcement (15d owner, 7d or 15d staff, 90d cap).
- **WebAuthn Passkeys (`@simplewebauthn/server@13.1.1`):** Optional convenience alongside password/PIN. `passkey_login_verify` mints a standard Supabase session via `admin.auth.admin.generateLink` + client `verifyOtp` (no custom JWT signing). Quick unlock (`LockScreen`) verifies WebAuthn assertions locally with P-256 ECDSA so it works offline while preserving the billing cart. Passkeys are bound to `WEBAUTHN_RP_ID` (`tillivo.pages.dev`).
- **Supermarket-Grade Scanner (`barcode-detector` + `zxing-wasm`):** Self-hosted `zxing_reader.wasm` (925 KB, MIT/Apache-2.0, zero runtime CDN) in `apps/web/public/scan/` cached via Workbox `CacheFirst`, running in `scannerWorker.ts`. Single-shot default closes and stops all `MediaStreamTrack`s immediately upon valid decode; EAN/UPC/ITF enforce GS1 checksums; Code128/39/QR require 2 identical reads within 400ms; `variants.barcode_norm` indexed in Postgres + Dexie v8.

## 2026-12-09: Action Pattern, Idempotent Onboarding, Dynamic Categories, Search & Returns

- **No Silent Failures (`useAction`, `ActionButton`, `globalErrors.ts`):** Every mutation uses `useAction` / `ActionButton` with ref-based double-tap protection and plain-language i18n errors; `installGlobalErrorHandlers()` reports code-only telemetry and displays `"Something went wrong. Your data is safe."`. Enforced by `pnpm check:actions`.
- **Idempotent Onboarding & Shop Selection (`idempotency_keys`, `organizations.onboarding_state`):** `owner-signup` stores and replays responses by `idempotencyKey`; `complete_onboarding` RPC updates the initial business and seeds categories once (`categories_seeded_at`); `App.tsx` redirects completed users away from `/login`, `/signup`, and `/onboarding` with `replace: true`; active business persists per user in `localStorage`.
- **Dynamic Categories:** Starter categories in `packages/shared/src/categories.ts` are localized seed data only (`en/hi/bn/or`), enforced by `pnpm check:categories`. Categories support `sort_order`, `deleted_at` soft delete with product migration, and unique normalized names per business.
- **Fast Product Search (`minisearch`, MIT):** Chose `minisearch` over `flexsearch` for built-in prefix/fuzzy search, `Intl.Segmenter` Unicode tokenization, and small footprint (~7 KB gzipped). Runs in `searchWorker.ts` with Dexie hooks and 4-language colour aliases (`5,000` variants p95 = `12.53 ms`, `50,000` variants p95 = `72.04 ms`).
- **Returns, Exchanges & Voids:** Largest-remainder integer paise allocation (`allocateProportionalPaise`) and floor coin reversals live in `packages/shared/src/returns.ts`; returns write atomic `returns`, `return_items`, `stock_movements` (`return`/`damage`), negative `payments`, `coin_ledger`, `credit_ledger`, and `audit_log` rows; over-returns flag `bills.needs_review = true`.

## 2026-12-10: Audit Corrections (Scheduled Cleanup, i18n Guard, Offline vs Bundle Size)

- **Keep-Alive Worker Now Runs Both Scheduled Jobs:** The 2026-12-08 decision above recorded a
  daily `image_cleanup` invocation, but `infra/keepalive-worker` only pinged
  `/auth/v1/health`, so orphaned photos were never purged and `storage_usage` never fell —
  a shop that filled its 100 MB quota could not free it. The Worker now also POSTs
  `/functions/v1/image_cleanup` with `x-cleanup-secret`, and its cron moved from every two
  days (`0 4 */2 * *`) to daily (`0 4 * * *`) to match the documented schedule. The two jobs
  are independently fault-isolated: either can fail without stopping the other, because the
  health ping is what keeps the Supabase free tier from pausing the project.
- **`verify_jwt = false` for `image_cleanup` Only:** The cron has no user JWT, so the call
  would have been rejected with 401 regardless. `supabase/config.toml` now disables JWT
  verification for that single function. Because the shared secret is then the only barrier
  in front of a delete loop, `image_cleanup` was changed to **fail closed**: it returns 500
  when `IMAGE_CLEANUP_SECRET` is unset, where it previously treated an unset secret as
  "allow every caller". It also rejects non-`POST` requests. Every other Edge Function is
  called from the browser with the anon key and keeps JWT verification.
- **`check:i18n` Now Scans Source for Used Keys:** Comparing `hi`/`bn`/`or` against `en.json`
  cannot catch a key that is missing from `en.json` itself — those render the raw key name to
  the shopkeeper. 21 such keys were live (for example the Businesses page showed
  `businesses.add`). `scripts/check-i18n.mjs` now extracts every `t('...')` call from
  `apps/web/src` and fails when any is undefined.
- **Offline Navigation Beats Bundle Size:** Route-level `React.lazy` splitting cut the initial
  bundle from `417 kB` to `383 kB` gzipped but broke offline navigation, since a route chunk
  that was never fetched cannot be fetched with no network; the `sync-safety` and
  `product-photos` offline specs failed. Reverted. `RULES.md` requires billing, scanning,
  stock and reports to work with no network, so that constraint wins over the size target.
  Revisiting this requires precaching every route chunk in the service worker first.
- **New `hi`/`bn`/`or` Strings Are AI Drafts — `needs native review`:** The locale keys added
  on 2026-12-10 (`businesses.*` additions, `items.price`, `items.outOfStock`, `items.flash`,
  `items.cameraPermissionDenied`, `items.cameraUnavailable`, `items.errors.notFound`,
  `scanner.torch`, `scanner.permissionDenied`, `scanner.cameraUnavailable`, `more.labels`,
  `settings.confirmLogoutEverywhere`, `nav.sectionOperations`, `nav.sectionShop`) are
  AI-drafted and carry the same `needs native review` status as the rest, per `RULES.md` §7.
- **`--size-touch-min` Discrepancy Left Open:** `tokens.css` sets `44px` while `RULES.md` §8
  requires `48px`. Not changed — it is a contradiction between two authored specs, and
  silently picking one would hide the question rather than settle it.

## 2026-12-10: Installable App Surface and Self-Updating PWA

- **Service Worker Moved from `autoUpdate` to `prompt` + a Managed Apply:** `registerType:
'autoUpdate'` calls `skipWaiting()` and lets the new worker seize the page that is already
  running, after which Workbox's `cleanupOutdatedCaches()` deletes the previous precached
  assets. The running page keeps executing the old JavaScript, so a lazily-loaded route the
  shopkeeper had not opened yet (for example Reports) can fail to load — offline, mid-bill,
  with no way back. The new worker is now left waiting and `src/lib/appUpdate.ts` decides
  when to let it through. Verified against the built `sw.js`: it carries the
  `SKIP_WAITING` message listener and no `clientsClaim`.
- **Updates Still Install On Their Own, but Never Over a Sale:** the manager checks on
  launch, on window focus, when the network returns, and every 30 minutes — an installed app
  can stay open for days and would otherwise never ask. When an update is ready it is applied
  at once, unless `src/lib/appBusy.ts` reports a bill in progress; then it is held, the
  AppShell shows a quiet strip, and it installs by itself the moment the sale finishes. The
  cart lives in React state only, so a reload during a sale would lose it.
- **A First Install Is Not an Update:** a worker also sits in `waiting` during the very first
  install, when there is no controller. Reloading then would restart the app on the
  shopkeeper's first ever visit for no reason, so a pending update requires both a waiting
  worker and an existing controller. A unit test caught this.
- **Install Affordance Always Shows a Truthful State:** `beforeinstallprompt` fires once and
  early, so it is captured in `main.tsx` before React mounts. iOS Safari and Firefox never
  fire it at all, so those get the browser's own steps rather than a button that cannot work;
  an in-app browser (WhatsApp, Instagram) is told plainly to open the page elsewhere. Because
  the event never fires again after a successful install and a browser tab still reports
  `display-mode: browser`, the installed state is remembered — and cleared again if the event
  later fires, which means the app was uninstalled.
- **Touch Target Raised to 48px:** `--size-touch-min` was 44px against `RULES.md` §8's 48px.
  This POS is used one-handed at speed, so the rule wins; the `/items` filter chips, which
  were a fixed 36px, now use the token. The 2026-12-08 audit had left this contradiction open.
- **Bundle Cost of This Work:** initial JS went from `416.68 kB` to `423.00 kB` gzipped
  (+6.3 kB) for the install and update surfaces. Still over the `< 250 kB` target, which
  remains the project's largest known gap.
- **New `hi`/`bn`/`or` Strings Are AI Drafts — `needs native review`:** the `pwa.*` keys and
  the strings added while removing hardcoded English from Settings, Data status, Items, the
  landing page and the error boundary are AI-drafted, per `RULES.md` §7.

## 2026-12-11 — M17 SaaS Accounts

- **Scope change (owner instruction):** transactional email for owners is now in scope (verification code, password reset code, new sign-in alert). Still no marketing/receipt email, no SMS.
- **Own OTP over Supabase Auth email:** keeps the username + synthetic-email auth model (staff PIN login, offline cache, existing accounts) untouched. Codes are HMAC-hashed in `email_otps`, mirroring `wa_otps`.
- **Email provider:** HTTP API, no SDK. Brevo (free 300/day, works with one verified sender address — no domain needed) is the default; Resend supported when a domain is verified. Chosen by `EMAIL_PROVIDER`.
- **Avatar storage:** 256px WebP data URL on `profiles.avatar_url` (≤120 KB check). Ceiling: fine for profile photos; move to the `product-images`-style bucket if avatars are ever shown in large lists.
- **Real remote sign-out:** device revocation deletes the bound `auth.sessions` row (refresh token dies) instead of only flagging `device_sessions`.
- **Translations:** account UI strings and email templates in hi/bn/or are AI drafts — `needs native review`.
- **Native-review flags (M17 strings):** `auth.signupSubtitle` (no longer says "no email needed"); hi `account.security.strength2` ("ठीक-ठाक" vs "सामान्य"); hi `account.email.attemptsLeft_*` ("मौका" vs "प्रयास"); or `account.devices.signOutPersonTitle` (suffix ଙ୍କୁ after `{{name}}`); or `auth.forgot.sentGeneric` (long sentence).

## 2026-12-11: M18 First-Day Journey and Bill Sharing

- **The customer's receipt is a page, not a PDF file:** the WhatsApp message already carries the `/b/:token` link. The page's "Save PDF" uses the browser's print dialog with a print stylesheet, so no PDF library ships to every phone.
- **Send to any number without saving a customer:** walk-in customers often want the bill on WhatsApp without joining loyalty. `wa.me/91XXXXXXXXXX` opens the chat even when the number is not in the shopkeeper's contacts. Nothing is stored.
- **QR code for the bill link:** the customer scans it with their own camera, so no phone number changes hands. The link works once the bill syncs, and the screen says so while the outbox still holds it.
- **Short cash is blocked:** a cash bill can no longer be confirmed when "cash received" is below the total. It used to save as fully paid, so Day close could not balance. An empty box means exact cash; when the customer pays less, go Back and give a discount.
- **Setup checklist only for new shops:** owner-only, until the shop has 10 bills; "Do later" hides it for the session. The "sent a bill" step is remembered per business on the device, so a second device may show it until a bill is shared there.
- **Signed-in refreshes are silent:** `refreshSession()` shows the full-screen loader only when nobody is signed in, so saving Settings no longer remounts the page. Routes are keyed by the active business, so switching shops still starts every screen fresh and an open cart never carries over.
- **One install module:** `lib/pwaInstall.ts` (from 19cad86) is the only `beforeinstallprompt` handler; the landing page and the setup checklist use `usePwaInstall`.
- **New hi/bn/or strings are AI drafts — `needs native review`** (`billDone.*`, `recentBills.*`, `setup.*`, `publicBill.*`, `home.features.*`, new `bill.*` keys).

## 2026-12-11: M19 Bill History, Customer Purchases, Item Delete

- **Delete is a soft delete:** `bill_items.variant_id` references variants and old bills must keep their lines, so "Delete item" sets `active = false` (synced) instead of removing rows. The old local-only hard delete was removed: it never reached the server, so the item came back on other devices and kept blocking its barcode.
- **Only active items reserve a barcode:** the unique key on `variants (business_id, barcode)` is now a partial index `where active` (migration `20261211000003`). Deleted items keep their barcode as history, and every lookup (billing, stock CSV import, the add-item duplicate check) picks the active item. Restoring an item whose barcode has been re-used is refused.
- **Bills search spans all dates:** search by bill no., customer name or phone digits ignores the period chips, because customers come back for old bills. The period list loads that whole period in memory (`ponytail` note in `billRepo.listBillHistory`); add a `[businessId+createdAt]` Dexie index with cursor paging if a shop passes ~50k bills.
- **Cashiers see their own bills:** the Bills list and bill pages use `can_view_all_reports`; anyone without it sees only the bills they made.
- **"Add customer" never renames a saved number:** the form looks the number up and points to the saved customer.
- **New hi/bn/or strings are AI drafts — `needs native review`.** Flags: hi `bills.onCredit`, `customers.favourites`, `bills.approvedBy`, `bills.eventRefund`; bn `bills.onCredit` (বাকিতে vs উধার), `items.undo`; or `bills.onCredit` (ବାକିରେ vs ଉଧାରରେ), `bills.refundMethods.coins` spelling, `items.undo`, `customers.favourites`.
