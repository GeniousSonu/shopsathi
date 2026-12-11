# ARCHITECTURE: Tillivo

Companion to `PRD.md`. The PRD says what to build. This file says how the system works and how data moves. If this file and the PRD disagree, stop and ask the product owner.

---

## 1. System overview

```
 ┌──────────────────────────── Phone (Chrome, installed PWA) ───────────────────────────┐
 │                                                                                      │
 │  UI (React)  ──►  Domain layer (/packages/shared: money, coins, permissions)         │
 │      │                         │                                                     │
 │      ▼                         ▼                                                     │
 │  Repository interface ──►  Dexie (IndexedDB)  ◄── single source of truth on device   │
 │                                │                                                     │
 │                         Outbox + Sync engine                                         │
 │                                │                                                     │
 │  Device APIs: Camera (scan) · Web Bluetooth (printer) · Share / wa.me · Service Worker│
 └────────────────────────────────┼─────────────────────────────────────────────────────┘
                                  │ HTTPS, only when online
                                  ▼
 ┌──────────────────────── Supabase (free tier) ────────────────────────┐
 │  Auth · Postgres + RLS · Edge Functions · Storage                    │
 │  Edge Functions: owner signup, staff create, PIN login, recovery,    │
 │                  get_public_bill, demo seed                          │
 └──────────────────────────────────────────────────────────────────────┘
        ▲                                         ▲
        │ static files                            │ cron ping
 ┌──────┴────────────┐                    ┌───────┴───────────┐
 │ Cloudflare Pages  │                    │ Cloudflare Worker │
 │ (app + public bill│                    │ keep-alive        │
 │  page)            │                    └───────────────────┘
 └───────────────────┘
```

Principle: **the phone is the system. The cloud is a sync and backup target.** Selling must never depend on the network.

---

## 2. Layers and responsibilities

| Layer      | Location                    | Responsibility                                                               | Must not                                            |
| ---------- | --------------------------- | ---------------------------------------------------------------------------- | --------------------------------------------------- |
| UI         | `apps/web/src/features/*`   | Screens, forms, i18n text, input handling                                    | Calculate money or coins, talk to Supabase directly |
| Domain     | `packages/shared`           | Money math, discount rules, coin earn/redeem, permission checks, zod schemas | Touch the DOM, network or storage                   |
| Repository | `apps/web/src/data/repos/*` | Typed read/write API used by UI. Reads and writes local DB, adds to outbox   | Leak Dexie or Supabase types to UI                  |
| Local DB   | `apps/web/src/data/db.ts`   | Dexie tables mirroring server schema, indexes                                | Hold derived numbers that cannot be recomputed      |
| Sync       | `apps/web/src/data/sync/*`  | Push outbox, pull changes, retries, status                                   | Block UI, drop failed items silently                |
| Device     | `apps/web/src/device/*`     | Scanner, printer, share, camera permissions wrappers                         | Be imported outside `device/` and feature hooks     |
| Server     | `supabase/*`                | Schema, RLS, edge functions                                                  | Trust the client for permissions                    |

Dependencies point downward only: UI → Repository → Domain/Local DB. Domain depends on nothing.

---

## 3. Core flows

### 3.1 Making a sale (offline-safe)

1. Cashier opens Bill screen. A draft cart exists only in memory and local draft storage.
2. Scan: the scanner returns a code. Repository looks up the variant by `(business_id, barcode)` in Dexie. Found: add line. Not found: show "Item not found" with Add Item shortcut (for permitted roles).
3. Domain `calculateBill(cart, discounts, coinRequest, rules)` returns line totals, discounts, coin discount, round-off, total, coins to earn. Pure function; UI only displays.
4. Discount above role limit or price below minimum: approval dialog. Manager/owner PIN is checked against locally cached salted hashes. Approver id goes on the bill.
5. Customer attach (optional): lookup by phone in Dexie.
6. Payment: cash, UPI (QR shown, staff confirms), credit, or split. Domain validates that payments sum to total.
7. Save: ONE Dexie transaction writes bill, bill items, payments, stock movements (negative), coin ledger entries (redeem and earn), credit ledger entry if any, audit entries if approvals, and outbox rows. All or nothing.
8. Done screen: print, WhatsApp, new bill. Both actions read the saved bill; failure does not affect the saved bill.
9. Sync engine pushes outbox rows when online. Server validates and inserts. Server never rewrites a completed bill.

### 3.2 Sync

```
 local write ─► Dexie table + outbox row (status: pending)
                      │
 online? ──yes──► push batch (ordered by created_at) ─► server upsert by id (idempotent)
                      │                                       │
                      │◄────────── ack ids ───────────────────┘
                      ▼
 mark outbox done ─► pull changes: per table, updated_at > last_pulled_at, scoped by RLS
                      ▼
 merge into Dexie (append-only: insert if missing; editable: last-write-wins by updated_at)
```

- Idempotency: every row has a client UUID; re-sending is safe.
- Failures: exponential backoff, max interval 5 minutes, outbox row keeps `attempts` and `last_error`. Permanent validation failure moves the row to a "needs attention" list visible to the owner. Never delete silently.
- Order: parents before children within a batch (bill before items).
- Status shown to user: Synced / Syncing / Offline with pending count.

### 3.3 Authentication

- Owner: username + password through Supabase Auth using synthetic email `username@shop.local`.
- Staff: edge function `staff_login(shop_code, username, pin)` checks lockout counters, verifies PIN hash, returns a Supabase session. 5 failures lock 10 minutes.
- Session cached on device. Offline: cached session continues for up to 30 days; a disabled staff account is enforced at next successful sync.
- Staff and role data are cached locally for offline permission checks, but the server (RLS) is the final authority on sync.
- Recovery codes: 10 single-use codes, stored hashed, shown once.
- **Accounts (M17):** `profiles` adds `email`, `email_verified_at`, `phone`, `avatar_url` (256px WebP data URL). Teammates can read name/avatar only (column grants); own private fields come from `get_my_profile()`, edits go through `update_my_profile()`. Email is server-owned.
- **Email OTP:** Edge Function `account` (`send_email_code`, `verify_email_code`, `request_password_reset`, `reset_password`, `resolve_login`, `change_password`, `new_device_alert`). Codes: 6 digits, 10 min TTL, 5 tries, 60 s resend cooldown, 5/hour, stored as HMAC in server-only `email_otps`. Reset requests never reveal whether an account exists. Mail goes out via `_shared/email.ts` (Brevo or Resend HTTP API).
- **Devices:** `device_sessions.auth_session_id` binds each device to its Supabase auth session. Signing a device out (`revoke_device_session`, `revoke_other_device_sessions`, `admin_end_user_sessions`) also deletes that `auth.sessions` row, so its refresh token stops working; the app logs out at its next `session_touch`. A newer sign-in on a signed-out device (JWT `amr` timestamp after the revocation) starts a fresh device session. Password reset ends all sessions; password change can end all others.
- **Online login is server-checked:** with a cached account, the password is verified against Supabase when online (so a changed/reset password takes effect everywhere); the cached hash is used only offline.

### 3.4 Coins

- Settings live on the organization (optional per-business override).
- On bill save, domain `computeCoins(billPaid, rules)` returns coins to earn. `validateRedeem(balance, requested, billTotal, rules)` returns the allowed redeem amount.
- Ledger rows: `earn`, `redeem`, `reverse`, `adjust`, `expire`. Balance = sum for `(org_id, customer_id)`.
- Customers belong to the organization, so all businesses of that owner share one balance.
- Offline overdraft: allowed, flagged on the owner dashboard, repaid by later earn entries (PRD 6.3).

### 3.5 Public bill page

`/b/:token` → calls RPC `get_public_bill(token)` (security definer, returns only that bill and that customer's coin balance, rate limited). No session needed. Bills not yet synced have no link; the WhatsApp text carries a plain summary.

### 3.6 Printing

1. Receipt model built from the saved bill (pure function).
2. Renderer: text mode (ESC/POS bytes) for Latin/Devanagari when the printer supports it; **bitmap mode** (canvas to 1-bit raster) for Bengali and Odia or when the font is uncertain.
3. Web Bluetooth sends chunks to the paired printer (chunk size and delay per printer profile).
4. If Bluetooth is unavailable: PDF share sheet.

### 3.7 WhatsApp & OTP Gateway

- **Transport abstraction:** Business logic depends only on `WhatsAppTransport` (`connect`, `disconnect`, `requestPairingCode`, `checkNumber`, `sendText`, events). `BaileysTransport` wraps `@whiskeysockets/baileys` v7; `FakeTransport` powers automated tests. This allows swapping to the official WhatsApp Business Cloud API later without changing app/queue logic.
- **Gateway (`apps/wa-gateway`):** Persistent Node 20+ ESM service making **outbound-only** connections to Supabase and WhatsApp (no public inbound port; optional `127.0.0.1` health endpoint).
- **Queue & Auth State:** App/Edge Functions enqueue into `wa_outbox`; the gateway claims jobs via `claim_wa_outbox` (`FOR UPDATE SKIP LOCKED`) ordered by priority (`otp=0`, `bill=1`, `others=2`, `campaign=3`). Baileys creds and Signal keys are stored encrypted (`AES-256-GCM`) in `wa_auth_state` via `makeCacheableSignalKeyStore`.
- **OTP flows:** `wa-otp-request` / `wa-otp-verify` / `owner-recovery-otp` Edge Functions generate 6-digit CSPRNG codes, store `HMAC-SHA256` hashes in `wa_otps` (5-min expiry, max 3 attempts, 60s resend), and enqueue priority-0 `wa_outbox` jobs.
- **Fallback:** Whenever offline, gateway heartbeat is stale (>2 min), session is unlinked/paused, or `not_on_whatsapp`, `shareBill()` falls back to `https://wa.me/91<phone>?text=...` and coin redemption falls back to manager PIN.

### 3.8 Demo mode

Edge function `seed_demo` creates a temporary organization with sample businesses, products, customers and 30 days of bills, marked `is_demo = true`, deleted after 7 days by a scheduled job. Demo orgs cannot trigger WhatsApp links with real numbers.

---

## 4. Multi-tenancy and access control

- Tenant = organization. Every business-scoped row has `business_id`; every org-scoped row has `org_id`.
- RLS policy pattern: a row is visible if the user has an active membership for its `org_id` and (`business_id` is null in membership OR equals the row's `business_id`).
- Field-level secrets (cost price, profit): stored in the same table but exposed through views that omit them for cashier role; cashier queries use the view. Local cache for cashier excludes cost fields entirely.
- Roles are presets over a `permissions` JSON; both client and RLS functions read the same permission keys. Add a key in one place (`packages/shared/permissions.ts`) and a migration.
- Platform admin has no access to bills or customers.

---

## 5. Data and money rules (summary)

- Money: integer paise. Quantities: integers. No floats anywhere in money paths.
- Rounding: done once, in domain `roundTotal`, by rule "nearest ₹1", with the difference stored as `round_off_paise`.
- Time: UTC stored, `Asia/Kolkata` displayed.
- IDs: UUID v7 generated on device.
- Stock and coin balances are derived from append-only movements.
- Bills and ledgers are never updated or deleted. Fixes are reversing rows.

---

## 6. Deployment and environments

| Environment | Frontend                                     | Backend                     | Purpose               |
| ----------- | -------------------------------------------- | --------------------------- | --------------------- |
| local       | Vite dev server                              | Supabase CLI (local Docker) | Development           |
| preview     | Cloudflare Pages preview per branch          | Supabase `dev` project      | Review each milestone |
| production  | Cloudflare Pages main branch (`*.pages.dev`) | Supabase `prod` project     | Pilot and demo        |

- Migrations in `supabase/migrations` are applied in CI before deploy. Never edit the database by hand.
- Env vars (Cloudflare and Supabase dashboards only): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_POSTHOG_KEY`, `VITE_SENTRY_DSN`. Service key exists only in Edge Function secrets.
- Service worker: precache app shell and fonts; versioned; update prompt "New version ready, restart" (never force-reload during a sale).
- Keep-alive Worker pings a lightweight health endpoint daily so the free database does not pause.

---

## 7. Failure modes and handling

| Failure                                   | Behavior                                                                                                             |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| No internet                               | Everything works locally; status shows Offline                                                                       |
| Sync server error                         | Retry with backoff; data stays local; owner sees pending count                                                       |
| Camera permission denied                  | Plain help screen; manual code entry still works                                                                     |
| Barcode not found                         | Offer Add Item (permitted roles) or quick-sell tile                                                                  |
| Printer disconnected                      | Reconnect prompt; offer PDF share; bill is already saved                                                             |
| Browser storage cleared                   | Next login pulls from server; unsynced bills are lost, so the app warns when pending count is high and nags for sync |
| Device lost                               | Owner disables the staff account; server stops sync for that user                                                    |
| Two devices edit a price                  | Last write wins; conflict recorded in audit log                                                                      |
| Duplicate push                            | Idempotent upsert by id, no duplicates                                                                               |
| Supabase paused or down                   | Same as no internet                                                                                                  |
| Coin overdraft from offline double redeem | Allowed; flagged to owner                                                                                            |
| Gateway down / heartbeat stale (>2 min)   | App marks gateway offline; falls back to manual `wa.me` and manager PIN                                              |
| WhatsApp number logged out / banned       | Gateway sets `needs_relink` / `paused`, clears auth if logged out, alerts owner; manual `wa.me` remains available    |
| Customer number not on WhatsApp           | Gateway marks outbox `not_on_whatsapp`; app offers manual `wa.me` or manager PIN fallback                            |

Storage safety: request persistent storage (`navigator.storage.persist()`) and show a prompt to sync daily if the device has unsynced data older than 24 hours.

---

## 8. Observability

- Sentry: unhandled errors, sync failures (no personal data).
- PostHog: events listed in PRD Section 16.
- In-app Diagnostics screen (owner only): app version, device code, last sync, outbox size, last errors, storage usage, with a "copy diagnostics" button.

---

## 9. Evolution path (do not build now)

- Swap repository backend to Cloudflare D1/Workers if Supabase limits bite.
- Wrap PWA as TWA for Play Store.
- Official WhatsApp Business API behind `shareBill()`.
- Custom domain and branded sender when going commercial.
- Cross-owner coin network (requires a new trust model; not in v1).

---

## 8. Schema Source of Truth, Centralized RLS & Deployment Order

- **Schema Source of Truth:** SQL migrations (`supabase/migrations/`) are the single source of truth. `pnpm db:types` generates `packages/shared/src/generatedSchema.ts` (`SERVER_TABLE_COLUMNS`) alongside `packages/shared/src/database.types.ts`. `packages/shared/src/syncMapper.ts` (`toServerRow`, `fromServerRow`) maps all `camelCase` Dexie fields and legacy aliases (`kind -> reason`, `imageDataUrl -> image_path`) and strips local-only/unknown keys before `sync_push`.
- **Centralized RLS & Verification Triggers:** All 15 synced tables use `SECURITY DEFINER` helpers (`is_org_member`, `is_org_owner`, `has_business_access`, `has_permission`) with `SET search_path = public` and an index on `memberships(user_id, org_id, active, business_id)`. `BEFORE INSERT` triggers (`sync_verify_parent_tenant`) fill `created_by`/`actor` and reject cross-tenant parent mismatches with `TENANT_MISMATCH`.
- **Error Classification & Version Handshake:** `schema_version` + `sync_push` / `sync_pull` handshake prevents quarantining rows when client/server versions differ. Environment errors (`42703`, `42P01`, `401`, `5xx`, timeouts, rate limits) and owner/manager `42501` RLS errors remain queued (`pending`) and emit `sync_schema_error` telemetry; only genuine data/cashier-permission errors go to `quarantine` with `errorCode` (`S-<code>` or `PERMISSION_DENIED`). Failed parents hold child rows (`blocked_by_parent`).
- **Deployment Order:** Always deploy in strict order: (1) apply SQL migrations (`supabase db push`), (2) deploy Edge Functions, (3) run `pnpm audit:schema`, `pnpm test:rls:matrix`, and `pnpm test:sync:contract`, (4) build & deploy `apps/web` to Cloudflare Pages.

---

## 9. Product Photos Architecture

- **Storage Abstraction (`ImageStore`):** `packages/shared/src/imageStore.ts` defines `ImageStore` (`requestUploadUrls`, `uploadToSignedUrl`, `confirmUpload`, `getPublicUrl`), implemented by `SupabaseImageStore` (`apps/web/src/data/storage/supabaseImageStore.ts`). When storage nears Supabase free-tier limits (1 GB storage / 2 GB egress), swap in Cloudflare R2 (via a signed-PUT Worker) or Cloudinary by implementing `ImageStore` with zero UI or Dexie changes.
- **Client Processing & Deduplication:** `apps/web/src/device/camera.ts` coordinates a single `MediaStream` shared between the barcode scanner and `LivePhotoCameraModal`. `imageWorker.ts` (`imageProcessor.ts`) decodes with `createImageBitmap({ imageOrientation: 'from-image' })`, center-crops 1:1, encodes main (≤ 800×800, ≤ 80 KB target / 100 KB ceiling) + thumb (160×160, ≤ 8 KB) in WebP (JPEG fallback), strips all EXIF/GPS, and deduplicates by SHA-256.
- **Offline Storage & Upload Lane:** `localImages` stores local blobs (`mainBlob`, `thumbBlob`); `productImages` metadata + `products.imageId` / `variants.imageId` sync via `sync_push`. Then `uploadPendingProductImages` requests signed URLs (`image_upload_url`), `PUT`s both blobs, and calls `image_confirm` (which verifies magic bytes & size and updates `storage_usage`). Environment errors retry silently; quota/verification/permission denials quarantine cleanly.
- **SW Cache & Eviction:** Workbox caches `/storage/v1/object/public/product-images/*` (`CacheFirst`, max 500 entries, 30 days, `purgeOnQuotaError`). `evictOldMainBlobs` evicts uploaded `mainBlob`s oldest-first above 150 MB while keeping thumbnails permanently.
