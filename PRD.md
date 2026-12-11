# PRD: Tillivo (working name) — Multi-Shop Billing, Inventory and Loyalty Coin App

Version 1.0 · Status: Approved for build · Owner: Product owner (the user) · Lead engineer: Claude · Build agent: Antigravity

---

## 0. How agents must use this document

1. This PRD is the single source of truth. Read it fully before writing any code.
2. Build in the order of Section 14 (Milestones). Do not skip ahead. Do not start a milestone until the previous one meets its Definition of Done (DoD).
3. If something is unclear, contradictory, or missing, STOP and ask the product owner. Do not guess on money, coins, permissions, or data deletion. Log the question in Section 17 ("Open questions").
4. Functionality first, visual polish later. Milestones 1-13 use clean, plain, token-based UI. Milestone 14 is the visual design pass. Never hardcode colors, spacing or fonts; use design tokens from day one so the restyle is cheap.
5. Every user-facing string must go through i18n (Section 12). No hardcoded text in components.
6. Commit small, with clear messages. Every milestone ends with a working, deployable build.
7. Words used: MUST = required, SHOULD = strongly preferred, MUST NOT = forbidden.

---

## 1. Product summary

Tillivo is a phone-first web app (installable PWA) for small Indian shops. It replaces handwritten billing, stock registers and discount tracking. A shop boy scans a barcode with the phone camera, a bill is made in seconds, printed on a small Bluetooth printer, and sent on WhatsApp. Customers earn loyalty "coins" that work across every business the same owner runs.

First customer: the product owner's uncle, who runs a shoe store at a rural railway-station bazaar, and also owns a nursery, an imitation/cosmetics shop and a temporary-jewellery shop. Later: sold as SaaS to other local shop owners.

### 1.1 Core promise

"Scan, bill, send. In under 30 seconds, in your own language, even with no internet."

### 1.2 Success criteria (v1 pilot)

- A new shop boy completes a first bill in under 30 seconds after 5 minutes of training.
- The app works fully offline for billing and stock, and syncs automatically when online.
- Owner sees today's sales, best sellers and low stock without opening any register.
- Coins can be earned and redeemed correctly across all businesses of one owner, with zero balance errors.
- A demo can be shown to a stranger on a phone in under 2 minutes with realistic sample data.

---

## 2. Goals and non-goals

### Goals (v1)

- Barcode-based billing and stock for shoes first, then nursery, jewellery, cosmetics.
- Cross-shop loyalty coins under one owner.
- Roles and permissions for owner, manager and shop boy.
- English, Hindi, Bengali, Odia.
- Offline-first PWA, installable, fast on low-end Android phones.
- 100% free stack and free hosting until the product is proven.

### Non-goals (v1) — MUST NOT build yet

- Online store, delivery, or customer-facing shopping app.
- Payment gateway integration or automatic UPI confirmation.
- GST filing, e-invoicing, or e-way bills. (Optional GSTIN and tax fields may be stored; no compliance features.)
- Marketing email, SMS OTP, or paid official WhatsApp Business API. (2026-12-11, owner instruction: transactional account email — verification codes, password reset codes and new sign-in alerts for owners — is IN scope; see M17.) (Unofficial WhatsApp automation and WhatsApp OTP via a self-hosted `@whiskeysockets/baileys` gateway are in scope as an optional, gracefully degrading layer.)
- Native iOS or Android apps (a TWA wrapper may come later).
- Multi-owner shared coin network across different owners.
- Supplier purchase orders, accounting, payroll.
- AI features, voice billing (listed as future ideas only).

---

## 3. Users and roles

### 3.1 Personas

- **Owner (Uncle):** Low-to-medium tech comfort, Android phone, wants to see money, stock, and control discounts. Uses Hindi/Bengali/Odia.
- **Manager:** Trusted person running one business. Adds products, sees reports for that business, approves discounts.
- **Shop boy (Cashier):** Minimal tech skill. Only bills, scans, looks up stock. MUST NOT see cost price or profit.
- **Customer:** Never logs in. Receives a WhatsApp bill with a link to a public bill and coin-balance page.
- **Platform admin (product owner):** Internal. Can view shop sign-ups and usage counts only. MUST NOT read customer or bill details without explicit consent.

### 3.2 Permission matrix (defaults)

| Capability                    | Owner          | Manager             | Cashier              |
| ----------------------------- | -------------- | ------------------- | -------------------- |
| Create/bill sale              | Yes            | Yes                 | Yes                  |
| Discount within cashier limit | Yes            | Yes                 | Yes                  |
| Discount above limit          | Yes            | Yes                 | Needs approval       |
| Sell below minimum price      | Yes            | Needs owner setting | No                   |
| Void bill                     | Yes            | Yes (same day)      | No                   |
| Return/exchange               | Yes            | Yes                 | Needs approval       |
| Add/edit products and prices  | Yes            | Yes                 | No                   |
| See cost price and profit     | Yes            | Optional toggle     | No                   |
| Adjust stock manually         | Yes            | Yes                 | No                   |
| See reports                   | All businesses | Own business        | Own sales today only |
| Manage customers              | Yes            | Yes                 | View, add            |
| Adjust coins manually         | Yes            | No                  | No                   |
| Manage staff and permissions  | Yes            | No                  | No                   |
| Create/delete business        | Yes            | No                  | No                   |
| Export data                   | Yes            | Own business        | No                   |

Permissions are stored as a JSON flag set per membership, with the three roles as presets. The owner can toggle individual flags. Always check permissions on the server (row-level security) AND in the UI.

---

## 4. Constraints (non-negotiable)

- **Cost:** Everything free. No paid services, no domain purchase. Hosted on a free `*.pages.dev` address.
- **Email (updated 2026-12-11):** Owners give an email at sign-up and verify it with a 6-digit code. Email is used only for verification, password reset codes and new sign-in alerts, via a free-tier provider (Brevo or Resend). No marketing or receipt email. Staff never need email.
- **Devices:** Primarily low/mid-range Android phones, Chrome. Poor and intermittent internet.
- **Users:** Non-technical. Large touch targets, few screens, icons plus words.
- **Languages:** English, Hindi, Bengali, Odia — full coverage.
- **Open source first.** Before adding any library check its license: MIT, Apache-2.0, BSD, ISC are OK. GPL/AGPL libraries MUST NOT be added without owner approval.
- **Privacy:** Customer phone numbers are personal data (India's DPDP Act applies). See Section 11.

---

## 5. Tech stack (locked)

| Layer                | Choice                                                               | Notes                                                                    |
| -------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Language             | TypeScript (strict)                                                  | No `any` without comment                                                 |
| App                  | React 18 + Vite                                                      | SPA, PWA                                                                 |
| Styling              | Tailwind CSS + CSS variable design tokens                            | Headless primitives (Radix UI) styled by us. No prebuilt "template look" |
| PWA                  | vite-plugin-pwa (Workbox)                                            | Precache app shell, offline-ready                                        |
| Router               | React Router                                                         |                                                                          |
| Local DB             | Dexie (IndexedDB) + dexie-react-hooks                                | Source of truth on device                                                |
| Backend              | Supabase (Postgres, Auth, RLS, Edge Functions, Storage)              | Free tier                                                                |
| Forms and validation | react-hook-form + zod                                                | Shared schemas                                                           |
| i18n                 | i18next + react-i18next                                              | JSON files per language                                                  |
| Barcode              | Native `BarcodeDetector` where available, `@zxing/browser` fallback  | Camera scanning                                                          |
| Printing             | Web Bluetooth + ESC/POS (`esc-pos-encoder` or similar), PDF fallback | 58mm and 80mm paper                                                      |
| QR                   | `qrcode` library                                                     | UPI QR                                                                   |
| Analytics            | PostHog (free)                                                       | Privacy rules in Section 16                                              |
| Errors               | Sentry (free)                                                        | No personal data in reports                                              |
| Hosting              | Cloudflare Pages                                                     | Git-connected deploys                                                    |
| Keep-alive           | Cloudflare Worker cron                                               | Pings Supabase so free project does not pause                            |
| Tests                | Vitest, Testing Library, Playwright                                  |                                                                          |
| Package manager      | pnpm                                                                 |                                                                          |

MUST NOT: use Firebase, add a second backend, store secrets in the client, use floating-point math for money, load fonts or scripts from third-party CDNs at runtime (must work offline), or use Vercel-only features.

Design the data layer behind a repository interface so the backend can later be swapped (for example to Cloudflare D1) without rewriting screens.

---

## 6. Architecture

### 6.1 Offline-first principle

All reads and writes in the UI go to the local Dexie database first. A background sync engine pushes local changes to Supabase and pulls remote changes. The UI never waits for the network.

### 6.2 Sync design

- Every record has a client-generated UUID (v7 preferred), `created_at`, `updated_at`, and `device_id`.
- Local changes go into an **outbox** table. The sync engine sends them in order, retries with backoff, and marks them done.
- **Append-only records** (bills, bill items, payments, stock movements, coin ledger, credit ledger, audit log) never conflict. They are only inserted, never edited. Corrections are new reversing entries.
- **Editable records** (products, variants, customers, settings) use last-write-wins by `updated_at`. Conflicts on price fields are logged in the audit log.
- **Stock on hand** = sum of stock movements. Never store it as an editable number.
- **Coin balance** = sum of coin ledger entries. Never store it as an editable number (a cached value is allowed but must be recomputable).
- **Bill numbers** are generated offline as `{business_code}-{device_code}-{sequence}` (example `SHO-D1-000123`). Sequences are per device so offline devices never collide.
- Pull sync uses `updated_at > last_pulled_at` per table, scoped to the businesses the user may access.
- A visible, calm sync indicator shows: Synced, Syncing, Offline (with count of pending items). Never block the user.

### 6.3 Offline coin risk (accepted trade-off)

A customer could redeem the same coins at two shops while both are offline. Rule: the server accepts both ledger entries; if the balance goes negative, the customer is flagged "coin overdraft", the owner is shown it in the dashboard, and the next earn entries repay it. Never reject an already-completed sale.

### 6.4 Public bill page

Each synced bill has an unguessable `public_token`. The page `/b/:token` shows the bill and the customer's coin balance, fetched through a Supabase RPC (`get_public_bill`) that returns only that bill. No login. No listing. Offline-created bills: the WhatsApp message contains a plain-text bill summary immediately; the link is added once synced.

### 6.5 Repository layout

```
/apps/web            React PWA
/supabase/migrations SQL migrations (source of truth for schema)
/supabase/functions  Edge functions (staff creation, PIN login, public bill)
/packages/shared     zod schemas, types, money and coin logic (pure, tested)
/docs                PRD, decisions log
```

Money and coin calculations live ONLY in `/packages/shared` as pure functions with unit tests. The UI and the server both import them.

---

## 7. Data model

Money is stored as integer **paise** (₹1 = 100 paise). Quantities are integers. Dates are UTC timestamps; display in Asia/Kolkata. All tables have `id`, `created_at`, `updated_at`. Business-scoped tables carry `business_id`; org-scoped tables carry `org_id`. Row-level security is mandatory on every table.

| Table                 | Purpose and key fields                                                                                                                                                                                                                                        |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| organizations         | One per owner account. `name`, coin settings (`coin_name`, `earn_amount_paise`, `earn_coins`, `coin_value_paise`, `max_redeem_coins`, `expiry_months` nullable)                                                                                               |
| profiles              | `user_id`, `org_id`, `display_name`, `language`, `username`                                                                                                                                                                                                   |
| businesses            | `org_id`, `name`, `type` (shoe, nursery, jewellery, cosmetics, general), `code`, `address`, `phone`, `gstin` optional, `upi_id`, `receipt_footer`, `printer_paper` (58/80), per-business coin override nullable                                               |
| memberships           | `user_id`, `org_id`, `business_id` (null = all), `role`, `permissions` JSON, `max_discount_percent`, `active`                                                                                                                                                 |
| devices               | `business_id`, `name`, `code` for bill numbering                                                                                                                                                                                                              |
| categories            | `business_id`, `name`                                                                                                                                                                                                                                         |
| products              | `business_id`, `category_id`, `name`, `brand`, `image_path`, `active`                                                                                                                                                                                         |
| variants              | `product_id`, `business_id`, `sku`, `barcode`, `attributes` JSON (size, color), `mrp_paise`, `price_paise`, `min_price_paise`, `cost_paise` (hidden from cashier), `reorder_level`, `active`. Unique `(business_id, barcode)`                                 |
| stock_movements       | `variant_id`, `qty_delta`, `reason` (opening, purchase, sale, return, adjust, damage), `ref_id`, `created_by`, `device_id`                                                                                                                                    |
| customers             | `org_id`, `phone` (unique per org), `name`, `whatsapp_ok`, `consent_at`, `notes`                                                                                                                                                                              |
| bills                 | `business_id`, `bill_no`, `device_id`, `customer_id` nullable, `subtotal_paise`, `item_discount_paise`, `bill_discount_paise`, `coin_redeemed`, `coin_discount_paise`, `total_paise`, `status` (completed, void), `approved_by`, `public_token`, `created_by` |
| bill_items            | `bill_id`, `variant_id`, `name_snapshot`, `barcode_snapshot`, `qty`, `mrp_paise`, `unit_price_paise`, `discount_paise`, `line_total_paise`, `cost_snapshot_paise`                                                                                             |
| payments              | `bill_id`, `method` (cash, upi, credit), `amount_paise`, `reference`                                                                                                                                                                                          |
| coin_ledger           | `org_id`, `customer_id`, `business_id`, `bill_id`, `type` (earn, redeem, reverse, adjust, expire), `coins` (signed int), `note`, `created_by`                                                                                                                 |
| credit_ledger         | `customer_id`, `business_id`, `type` (charge, payment), `amount_paise`, `bill_id`                                                                                                                                                                             |
| returns, return_items | Link to original bill and items, refund method, reason, approver                                                                                                                                                                                              |
| audit_log             | `actor`, `action`, `entity`, `entity_id`, `meta` JSON. Records price changes, discounts above limit, voids, coin adjustments, stock adjustments, permission changes                                                                                           |
| sync_state            | Per device: last pull times per table                                                                                                                                                                                                                         |

Snapshots: bills copy product name, price and cost at sale time so later edits never change history.

---

## 8. Feature specifications

Each feature lists behavior and acceptance criteria (AC).

### 8.1 Accounts and login

> Updated by M17 (2026-12-11): owners sign in with username **or verified email**; sign-up collects name + email and asks for a 6-digit email code (skippable, then nudged by a banner); password reset by emailed code; Account page with profile, security and signed-in devices. The username + synthetic-email Supabase Auth model below is unchanged.

- Owner sign-up: shop/business name, owner name, username, password (min 8) or 6-digit PIN option, language. Creates organization and first business.
- Supabase Auth with synthetic email `{username}@shop.local` (never shown, never mailed). Email confirmation OFF.
- Staff login: **shop code + username + 6-digit PIN**. Staff accounts are created by the owner via a server function (service key never in the client).
- Lock after 5 wrong PIN attempts for 10 minutes (server-enforced).
- Recovery: at sign-up show 10 one-time recovery codes; owner must confirm they saved them. Owner can regenerate codes. Staff PIN reset is done by owner.
- Session persists on device. Optional app-lock PIN screen after 5 minutes idle (setting).
- AC: Owner can sign up, log out, log back in offline-cached session for 30 days; staff login blocked after 5 failures; no screen asks for an email.

### 8.2 Onboarding and business setup

- First-run wizard (max 4 screens): language, business type, UPI ID (optional), coin rules (defaults prefilled).
- Business type preloads categories (shoe: Men, Women, Kids, Sandals, Sports; nursery: Indoor, Outdoor, Seeds, Pots, Soil; etc.).
- AC: A new owner reaches the billing screen in under 3 minutes.

### 8.3 Products, variants and categories

- Product = model (e.g. "Bata Comfit Sandal"). Variant = size/colour with its own barcode and price.
- Add flow: scan barcode first. If barcode exists, open the item. If not, show quick-add with barcode prefilled: name, size, colour, MRP, selling price, min price, cost price, opening stock.
- Bulk add: after saving a product, "Add another size" repeats with fields prefilled.
- Items without barcodes (plants, jewellery): **generate our own barcode/SKU** and print a label (8.12).
- Product photos are optional, captured via an in-app live camera (or gallery fallback), processed in a Web Worker (1:1 center-crop, max 800×800 main ≤ 80 KB target / 100 KB ceiling and 160×160 thumbnail ≤ 8 KB, EXIF/GPS stripped, WebP with JPEG fallback), stored offline-first in Dexie, and uploaded silently via signed URLs.
- Search by name, brand, size, barcode, SKU. Search works offline.
- AC: Adding 20 variants of one shoe model takes under 5 minutes; duplicates by barcode are blocked with a clear message.

### 8.4 Barcode scanner

- Full-screen camera view with big viewfinder, torch toggle, vibrate/beep on success, continuous mode (scan many items without leaving).
- Supports EAN-13, EAN-8, UPC-A, Code 128, Code 39, QR.
- Manual entry fallback (type code) and a 6-digit quick code.
- Scanner MUST open in under 1.5 seconds and recognize a clear barcode in under 1 second on a mid-range phone.
- AC: Permission denied shows a plain-language help screen; scanner never freezes the UI.

### 8.5 Billing (POS) — the heart

Screen flow: **Bill screen** (cart, big Scan button, total always visible) → **Customer** (optional, phone lookup) → **Discount/coins** → **Payment** → **Done** (print, WhatsApp, New bill).

- Scan adds a line; scanning the same variant increases quantity. Tap quantity to edit. Swipe or tap to remove.
- Each line shows MRP (struck through), selling price, line discount.
- **Quick-sell tiles:** for non-barcode shops, the owner pins favourite items as big tiles.
- Discounts: per-line and whole-bill, by amount or percent. Cashier limited by `max_discount_percent`. Anything above limit or below `min_price` opens an **approval dialog** requiring a manager/owner PIN (verified against locally cached salted hashes so it works offline). Approver is recorded.
- Hold/resume: park up to 5 bills.
- Out-of-stock: warn but allow sale if owner setting "allow negative stock" is on (default on; stock goes negative and is flagged).
- Rounding: total rounded to nearest ₹1 by default; difference shown as "round off".
- Bill saves locally in one atomic transaction (bill, items, payments, stock movements, coin entries). If anything fails, nothing is saved.
- AC: 5-item bill in under 30 seconds; no network call blocks completion; two devices billing offline never produce duplicate bill numbers.

### 8.6 Customers

- Ask for phone/WhatsApp number once, at first purchase. Lookup by last 4+ digits. Name optional.
- Validate Indian mobile (10 digits, starts 6-9). Normalize to +91.
- Show a consent line on first capture: "Send bills and offers on WhatsApp?" with Yes/No, stored with timestamp. Without consent, never send offers.
- Optional business setting: verify customer phone once via WhatsApp OTP (`verified_at` badge). Customer detail shows consent state, verified badge, opt-out state, and message delivery status history.
- Customer screen: purchase history, coin balance, credit due.
- AC: Existing customer found in under 3 taps; shop boy can skip phone for walk-in without blocking the bill.

### 8.7 Payments

- Methods: Cash, UPI, Credit (udhaar), and split between cash+UPI.
- UPI: generate QR from the business UPI ID: `upi://pay?pa=<id>&pn=<shop>&am=<amount>&tn=<bill_no>`. Staff taps "Payment received" after checking their own UPI app. No automatic verification in v1. State this plainly in the UI.
- Cash: enter amount received; show change to return.
- Credit: requires a customer with a phone number; adds to credit ledger.
- AC: Totals always reconcile: sum of payments = bill total at completion.

### 8.8 Receipt, printing, WhatsApp

- Receipt contents: business name, address, phone, bill no, date/time, items (name, size, qty, price), discounts, coins used/earned, total, payment method, footer, QR to public bill (when synced).
- Print via Web Bluetooth ESC/POS to a 58/80mm printer. Printer is paired once per device and remembered. Fallback: share as PDF.
- WhatsApp: when an organization's WhatsApp session is connected and the gateway heartbeat is fresh, "Send on WhatsApp" queues a `wa_outbox` job and shows delivery status chips (`Queued`, `Sent`, `Delivered`, `Failed`). Whenever offline, paused, unlinked, gateway-offline, or the number is not on WhatsApp, fall back seamlessly to `https://wa.me/91XXXXXXXXXX?text=...` with prefilled bill summary and link.
- Receipt text must be tested in all four languages (printer font support for Bengali/Odia is limited, so render the receipt as a bitmap image for printing if the printer lacks fonts).
- AC: Print and WhatsApp work from the Done screen in one tap each; failure of either never loses the bill.

### 8.9 Coins (loyalty)

Defaults (all configurable by owner, per organization with optional per-business override):

- **Earn:** `earn_coins` per `earn_amount` paid. Default: 10 coins per ₹600 (that is 1 coin per ₹60), floor to whole coins. Earned on the **amount actually paid after discounts and after coin redemption**, never on the coin-discount part.
- **Redeem value:** 1 coin = ₹1 by default (`coin_value_paise` = 100).
- **Max per bill:** `max_redeem_coins` = 50 coins. Also never more than the bill total, and never more than the customer's balance.
- Coins are shared across ALL businesses of the same organization.
- Optional expiry (`expiry_months`, default none until the owner sets it). Expiry creates `expire` ledger entries.
- Ledger is append-only. Return of a bill creates `reverse` entries (remove earned coins, give back redeemed coins).
- Manual adjustment: owner only, reason required, audited.
- Redemption safety: customer must be identified by phone number; business setting `redeem_verification` (`off` | `manager_pin` | `whatsapp_otp`, default `manager_pin`). With `whatsapp_otp`, the billing screen requests and verifies a 6-digit WhatsApp OTP; if offline, gateway down, or number not on WhatsApp, it automatically falls back to manager PIN approval so a sale is never blocked. SMS OTP remains out of scope.
- Customer-facing: the public bill page shows balance and recent coin activity.
- Worked example: shoe ₹600, no discount, customer redeems 0 → pays ₹600 → earns 10 coins. Next bill ₹800, redeems 50 coins → coin discount ₹50 → pays ₹750 → earns floor(750/60)=12 coins.
- AC: Unit tests cover earn, redeem caps, rounding, returns, expiry and negative-balance flag. UI never lets a user type a coin number above the cap.

### 8.10 Inventory and stock

- Stock screen: list with on-hand, low-stock badge, filter by category/size.
- Actions: Add stock (purchase), Adjust (with reason), Mark damaged. Each creates a stock movement.
- Opening stock via bulk entry or CSV import (template provided).
- Low stock alert threshold per variant (`reorder_level`).
- Stock count mode: scan items continuously to count, review differences, then apply adjustments.
- AC: Stock on hand always equals sum of movements; every change is attributable to a user.

### 8.11 Returns, exchanges, voids

- Find the bill by scanning the bill QR, bill number, or customer phone.
- Return selected items; choose refund as cash, UPI, or coins/credit. Reverses coins. Restocks (or marks damaged).
- Exchange = return + new bill linked.
- Void: whole-bill cancellation by manager/owner within the same day; creates reversing entries; never deletes.
- AC: Nothing is ever deleted; history is traceable.

### 8.12 Labels (barcode stickers)

- Generate barcode/QR labels with name, price, and SKU for items without barcodes. Print to thermal label printer or as an A4 PDF sheet.
- AC: Scanner reads the generated labels reliably.

### 8.13 Udhaar (credit)

- Credit sale records the customer's due. Payments received reduce it. Customer screen shows due amount and history. Optional WhatsApp reminder message prefilled for the owner to send.
- AC: Credit balance equals sum of credit ledger.

### 8.14 Reports and dashboard

- Owner home: today's sales, bills count, cash vs UPI, top 5 items, low-stock count, coins issued/redeemed, sync status, per-business switcher and an "All businesses" view.
- Reports: sales by day/week/month; best sellers; slow movers (no sale in N days); profit (owner/permitted only); staff-wise sales and discounts given; discount report; payment split; credit due; stock value.
- Day close: expected cash vs counted cash, difference noted.
- Export to Excel/CSV and PDF.
- AC: Reports work offline from local data and match server totals after sync.

### 8.15 Staff and permissions

- Owner adds staff: name, username, PIN, role preset, business access, discount limit, permission toggles.
- Disable instantly (staff session ends at next sync).
- Staff activity view from the audit log.
- AC: A cashier cannot reach cost price, profit, or other-shop data even by editing URLs (verified by RLS tests).

### 8.16 Multi-business

- One organization, many businesses. Business switcher at the top. Each business has its own products, stock, bills, staff access and receipt style. Customers and coins are shared at organization level.
- Owner can add a new business any time (choose type, preloaded categories).
- Business-level admins (managers) see only their business.
- AC: Switching business is one tap and never mixes data.

### 8.17 Settings

Language (instant switch, per user), business profile, UPI ID, printer setup, coin rules, discount limits, allow-negative-stock, round-off, receipt footer, app lock, data export, backup, about/version.

### 8.18 Backup and export

- Daily automatic export prompt: Excel file of sales and stock saved/shared from the phone.
- Owner can export all data on demand.

### 8.19 Demo mode

### 8.20 WhatsApp automation (unofficial Baileys gateway)

- **Two session scopes:** `org` (one per organization, owner links their shop's WhatsApp number via pairing code or QR) and optional `platform` (single feature-flagged session for owner password recovery OTP).
- **Important notice:** Uses `@whiskeysockets/baileys` (unofficial, reverse-engineered). Never described to users as official. Owners are advised to use a separate shop number.
- **Safety & rate limits:** 2–6s random delay between sends, 60/hr and 300/day per org session (first 7 days warm-up cap 50/day), campaign cap 50/day (OFF by default, max 1/customer/week), due reminders max 1/customer/week, circuit breaker on 5 consecutive failures, instant kill switch, and automatic opt-out handling (`STOP`, `BAND`, `बंद`, `থামুন`, `ବନ୍ଦ`).
- **Graceful degradation:** If the gateway heartbeat is stale (>2 min), session is paused/needs relink, or the device is offline, the app falls back to manual `wa.me` links and manager PIN approval.

- One-tap "Try demo" creates a throwaway demo organization with sample shoe, nursery and jewellery data, sample customers and 30 days of bills.
- Banner "Demo data" shown. Demo orgs auto-expire after 7 days. Demo mode never sends real WhatsApp messages.
- AC: A stranger can see a full-looking dashboard within 10 seconds.

---

## 9. Screen inventory (v1)

Login · Sign-up · Onboarding wizard · Home/dashboard · Bill (cart) · Scanner · Customer picker · Discount/approval · Payment · Done · Hold list · Products list · Product/variant form · Stock · Stock count · Customers · Customer detail · Coins · Returns · Reports · Day close · Staff list · Staff form · Settings · Printer setup · Labels · Business switcher · Public bill page · Demo entry · Sync status · Help.

Navigation: bottom bar with 4 items max: Bill, Items, Customers, More (Reports/Settings). Cashier sees only Bill, Items (view), Customers.

---

## 10. UX rules

- One primary action per screen, button at least 48px tall, thumb-reachable at the bottom.
- Icons plus words, always. No icon-only buttons for important actions.
- Numbers in ₹ with Indian grouping (₹1,23,456). Support native digits per language setting (default Latin digits).
- Total amount always visible on billing screens.
- Plain, short sentences. Error messages say what to do next, in the user's language.
- Undo or confirm for destructive actions. Never auto-delete.
- Works in portrait on 360px-wide screens; landscape/tablet is allowed but not optimized.
- Dark mode not required in v1.
- Motion minimal; respect reduced motion.

---

## 11. Security and privacy

- Row-level security on every table, tested with automated policy tests for each role.
- No service-role key in client code. Staff creation, PIN verification, lockouts and recovery codes run in Edge Functions.
- Passwords/PINs hashed server-side; locally cached approver PIN hashes use salted slow hashing and are scoped to the business.
- Customer data: phone number and name only. Record WhatsApp consent. Provide "delete customer data" (anonymize) for owners. Include a short privacy notice in the app. Confirm current DPDP Act obligations before public launch.
- Analytics, error reports, and gateway logs MUST NOT contain OTP codes, auth keys, full phone numbers, names, bill amounts, message bodies, or item names. Phones in logs are masked as `+91XXXXXX1234`.
- Baileys auth state is encrypted at rest (`AES-256-GCM`); OTPs are stored only as `HMAC-SHA256` hashes and compared in constant time.
- Public bill token: at least 128 bits random. Rate-limit the RPC.
- Audit log is append-only.
- Secrets live only in Cloudflare/Supabase environment settings, never in the repo.

---

## 12. Internationalization

- Languages: `en`, `hi`, `bn`, `or`. Keys in `/apps/web/src/locales/{lang}.json`, grouped by feature.
- English is the source; other languages must reach 100% key coverage before a milestone is accepted (CI check fails on missing keys).
- Fonts: self-hosted, subset, `font-display: swap`: Noto Sans (Latin/Devanagari), Noto Sans Bengali, Noto Sans Oriya. Fonts precached for offline.
- Test long Hindi/Bengali/Odia strings for overflow on 360px screens.
- Translations drafted by AI MUST be marked "needs native review" in the decisions log until a native speaker approves them.
- Dates and numbers use `Intl` with `en-IN`, `hi-IN`, `bn-IN`, `or-IN`.
- Language can be changed from the login screen and from Settings without reload.

---

## 13. Non-functional requirements

- First load under 3 seconds on 3G-class connection after first visit (app shell cached). Initial JS under 250 KB gzipped for the billing route (lazy-load reports, charts, scanner library).
- Billing actions respond under 100 ms (local DB).
- Handles 5,000 variants and 50,000 bills per business on a low-end phone without lag (index properly; paginate lists).
- Works on Chrome for Android 100+. Safari/iOS best effort.
- Accessibility: contrast AA, labels on inputs, focus order, screen-reader names for buttons.
- Observability: Sentry errors, PostHog product events, uptime ping.
- Data safety: database backups via periodic export job (free-tier friendly); owner export always available.

---

## 14. Milestones (build order) with agent prompts

For each milestone: do the tasks, write tests, deploy a preview on Cloudflare Pages, then check the DoD. Report completion in `/docs/progress.md`. Stop and ask on any open question.

**M0 — Foundation**
Prompt: "Create the pnpm monorepo per PRD 6.5: React+Vite+TS strict, Tailwind with CSS-variable design tokens, vite-plugin-pwa, React Router, i18next with 4 languages scaffolded, Dexie, Supabase client, ESLint, Prettier, Vitest, Playwright, CI for lint/test/build, Cloudflare Pages deploy. Create `/packages/shared` with money and coin pure functions and tests. Add the Supabase migrations folder."
DoD: App installs as a PWA, shows a language switcher and an offline page; CI green; preview URL live.

**M1 — Auth and organization**
Prompt: "Implement PRD 8.1 and 8.2. Migrations for organizations, profiles, businesses, memberships with RLS. Edge functions for owner sign-up, staff creation, PIN login with lockout, recovery codes."
DoD: AC of 8.1 and 8.2 pass; RLS tests pass for owner vs staff.

**M2 — Local DB and sync engine**
Prompt: "Build the Dexie schema mirroring PRD 7, the outbox, pull/push sync, device registration, bill-number sequences, and the sync status indicator. Use a test table first, then migrate real tables as built."
DoD: Two browsers edit offline and converge; append-only tables never conflict; airplane-mode test passes.

**M3 — Products, variants, scanner**
Prompt: "Implement PRD 8.3 and 8.4 with categories, quick-add by scan, bulk-add sizes, search, image compression, and the camera scanner with fallback."
DoD: AC of 8.3 and 8.4 pass on a real mid-range Android phone.

**M4 — Stock**
Prompt: "Implement PRD 8.10 with stock movements, opening stock import, low-stock alerts and stock count mode."
DoD: Stock equals sum of movements in tests.

**M5 — Billing (POS)**
Prompt: "Implement PRD 8.5 and 8.7: cart, scan-to-add, quantity edit, discounts with approval dialogs, hold/resume, payments including UPI QR and split, atomic local save."
DoD: 30-second bill test passes; totals reconcile; offline bill numbers unique.

**M6 — Receipt, print, WhatsApp, public bill**
Prompt: "Implement PRD 8.8 and 6.4: receipt rendering, Bluetooth ESC/POS print with bitmap fallback and PDF share, wa.me message, `get_public_bill` RPC and public page."
DoD: Printing verified on at least two real 58mm printers; WhatsApp text correct in all four languages.

**M7 — Customers and coins**
Prompt: "Implement PRD 8.6 and 8.9 using the shared coin functions. Ledger, redemption caps, consent capture, customer detail, coin display on public bill."
DoD: All coin unit tests pass, including the worked example in 8.9.

**M8 — Returns, voids, udhaar, labels**
Prompt: "Implement PRD 8.11, 8.12, 8.13."
DoD: Returns reverse stock, money and coins correctly; nothing deleted.

**M9 — Staff and permissions**
Prompt: "Implement PRD 8.15 with permission flags enforced in UI and RLS, discount limits, approval flows, activity view."
DoD: Cashier cannot read cost, profit or other-shop data via UI or direct API calls.

**M10 — Multi-business**
Prompt: "Implement PRD 8.16: add business, switcher, per-business settings, all-business owner view, shared customers and coins."
DoD: Coins earned in shop A can be redeemed in shop B; staff of A cannot see B.

**M11 — Reports, day close, export**
Prompt: "Implement PRD 8.14 and 8.18 with offline reports, Excel/PDF export, day close."
DoD: Report totals match raw bills in tests.

**M12 — Full i18n pass**
Prompt: "Complete all four languages for every screen, fonts, overflow tests, `needs native review` log."
DoD: CI coverage check 100%; screenshots of every screen in all languages on 360px.

**M13 — Demo mode and analytics**
Prompt: "Implement PRD 8.19, PostHog events (Section 16), Sentry, keep-alive Worker, onboarding polish."
DoD: Demo orgs seed in under 10 seconds and expire; no personal data in events.

**M14 — Visual design pass**
Prompt: "Apply the final design system: bold, clean, professional palette, strong readable typography, consistent components. No generic template or gradient-heavy 'AI' look. Present 2 design directions to the product owner for approval before applying."
DoD: Owner approves; contrast AA; no functional regressions.

**M15 — Pilot and launch checklist**
Prompt: "Run the pilot checklist: install on uncle's phone, real products, real printer, two staff accounts, one week of use, bug triage, backup test, privacy notice, landing page, demo video script."
DoD: One full week of real use without data loss.

---

## 15. Testing requirements

- Unit tests for money, rounding, coin rules, permissions logic (target 95% on `/packages/shared`).
- RLS tests for every table and role.
- E2E (Playwright): sign-up, add product by manual barcode, bill with discount and coins, offline bill then sync, return, staff restriction.
- Manual device tests each milestone on a low-end Android phone, in airplane mode and on slow 3G.
- Never use real customer data in tests. Seed data is fake.

---

## 16. Analytics events (PostHog, no personal data)

`signup_completed`, `onboarding_step_completed`, `product_added`, `scan_success`, `scan_failed`, `bill_started`, `bill_completed` (item count and duration only, no amounts), `discount_approval_requested`, `print_success`, `print_failed`, `whatsapp_opened`, `coin_redeemed` (yes/no only), `sync_failed`, `language_changed`, `demo_started`.
Session replay is OFF by default (may show customer data). Mask all inputs if ever enabled.

---

## 17. Open questions (agents: ask the product owner; do not assume)

| #   | Question                                                              | Default if no answer by M5                  |
| --- | --------------------------------------------------------------------- | ------------------------------------------- |
| 1   | Final product name and logo?                                          | Resolved: **Tillivo** (final), logo pending |
| 2   | Is 1 coin = ₹1 correct?                                               | Yes                                         |
| 3   | Do coins expire? How long?                                            | No expiry                                   |
| 4   | Earn on amount paid after discount (not on MRP)?                      | Yes                                         |
| 5   | Which Bluetooth thermal printer model does uncle have/buy?            | Generic 58mm ESC/POS                        |
| 6   | Should cashiers be allowed to sell below minimum price with approval? | Yes, with manager PIN                       |
| 7   | Is GST/tax needed on bills for uncle's shops now?                     | No tax lines, optional GSTIN print          |
| 8   | Native-speaker reviewers for Hindi, Bengali, Odia?                    | AI drafts marked for review                 |
| 9   | Will uncle accept staff login with shop code + PIN?                   | Yes                                         |
| 10  | Should customers see a coin balance page without login?               | Yes via bill token only                     |

---

## 18. Do and do not

DO

- Keep every write local-first and idempotent.
- Use integer paise and shared pure functions for money and coins.
- Keep ledgers append-only; correct with reversing entries.
- Enforce permissions in RLS and in UI.
- Write tests with each feature; deploy a preview each milestone.
- Keep screens simple enough for a first-time shop boy.
- Log decisions in `/docs/decisions.md`.

DO NOT

- Add paid services, marketing email, SMS, or a custom domain dependency.
- Use floats for money, or compute coins in components.
- Delete financial records, or silently edit past bills.
- Put secrets, phone numbers or amounts in analytics, logs or the repo.
- Add features outside Section 2 without owner approval.
- Hardcode text, colors, or fonts.
- Load runtime assets from third-party CDNs.
- Reject a completed offline sale during sync.
- Start visual polish before M14.

---

## 19. Glossary

- **Variant:** one sellable size/colour of a product, with its own barcode, price and stock.
- **Paise:** 1/100 of a rupee; the integer unit for all money.
- **Ledger:** append-only list of entries whose sum is a balance.
- **Outbox:** local queue of changes waiting to sync.
- **Udhaar:** sale on credit.
- **TWA:** Trusted Web Activity, a way to ship a PWA on the Play Store (later).
- **RLS:** Row-level security in Postgres.
