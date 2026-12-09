# MEMORY: Project Context for Agents

Read this file at the start of every session. Update it at the end of every session. Keep it short and factual. Facts only, no opinions.

---

## 1. Project snapshot

- **Name:** Tillivo (FINAL name. Old working name retired.)
- **What:** Offline-first PWA for small Indian shops: barcode billing, stock, shared loyalty coins, WhatsApp bills.
- **First user:** Product owner's uncle, rural railway-station bazaar. Shoe store first. Later nursery, imitation/cosmetics, temporary jewellery shops under the same owner.
- **Goal path:** pilot with uncle → demo to other local shops → SaaS. Spend money only after the product is proven.
- **Team:** Product owner (decides), Claude (lead engineer, plans and writes prompts), Antigravity (builds from prompts).

## 2. Source documents

| File              | Purpose                                   |
| ----------------- | ----------------------------------------- |
| `PRD.md`          | What and why. Requirements and milestones |
| `ARCHITECTURE.md` | How it works                              |
| `RULES.md`        | How to work. Mandatory                    |
| `TASKS.md`        | Current work list and status              |
| `DESIGN.md`       | Temporary visual direction. Overridable   |
| `MEMORY.md`       | This file. Running context                |

Priority when documents conflict: product owner's latest instruction > `RULES.md` > `PRD.md` > `ARCHITECTURE.md` > `DESIGN.md`. If unsure, ask.

## 3. Locked decisions

- Stack: React + Vite + TypeScript, Tailwind, Dexie, Supabase, Cloudflare Pages, pnpm.
- Offline-first. Local DB is the source of truth on the device.
- Money in integer paise. Coins and stock derived from append-only ledgers.
- No email, no SMS, no paid services, no custom domain for now.
- Login: owner username + password; staff shop code + username + 6-digit PIN.
- Payments v1: cash, UPI QR (manual confirm), credit. No gateway.
- WhatsApp via `wa.me` link, manual send.
- Languages: English, Hindi, Bengali, Odia.
- Coins shared across all businesses of one owner. Default: 10 coins per ₹600 paid, 1 coin = ₹1, max 50 coins per bill.
- Functionality first, visual design at milestone M14.
- Free-tier hosting: Cloudflare Pages `*.pages.dev`.

## 4. Owner preferences

- Wants professional, minimal, industrial-standard look. No "AI slop" visuals, no unnecessary content.
- Wants confirmation before ambiguous decisions. Ask instead of guessing.
- Wants step-by-step instructions that agents can follow exactly.
- Non-technical end users: very simple screens.

## 5. Open questions

Tracked in `PRD.md` Section 17. Defaults applied for autonomous run:

| #   | Question                                   | Default Applied                    | Date       |
| --- | ------------------------------------------ | ---------------------------------- | ---------- |
| 1   | Final name and logo                        | Keep "Tillivo"                     | 2026-12-07 |
| 2   | 1 coin = ₹1?                               | Yes                                | 2026-12-07 |
| 3   | Coin expiry                                | No expiry                          | 2026-12-07 |
| 4   | Earn on amount paid after discount         | Yes                                | 2026-12-07 |
| 5   | Printer model                              | Generic 58mm ESC/POS               | 2026-12-07 |
| 6   | Cashier sell below min price with approval | Yes, with manager PIN              | 2026-12-07 |
| 7   | Tax lines on bills                         | No tax lines, optional GSTIN print | 2026-12-07 |
| 8   | Native reviewers for hi/bn/or              | AI drafts marked for review        | 2026-12-07 |
| 9   | Staff login with shop code + PIN           | Yes                                | 2026-12-07 |
| 10  | Public coin balance via bill token         | Yes via bill token only            | 2026-12-07 |

## 6. Current status

- Phase: Idempotent registration/shop selection, dynamic categories, fast search, product details/editing, and returns/exchanges/voids
- Last completed milestone: Cross-cutting ActionButton + 5 Areas (Onboarding, Categories, Search, Product Details, Returns/Voids)
- Preview URL: https://tillivo.pages.dev

## 7. Known issues and risks

- Web Bluetooth printing varies by printer model; needs real-device testing.
- Bengali/Odia printing likely needs bitmap rendering.
- Supabase free projects pause when idle; keep-alive Worker required.
- Offline double redemption of coins can cause overdraft (accepted, flagged).
- AI-written Hindi/Bengali/Odia text needs native-speaker review.
- WhatsApp automation uses `@whiskeysockets/baileys@7.1.1` (unofficial, reverse-engineered; ban risk; LID/PN JID handling in v7).
- License exception: `@whiskeysockets/baileys` is MIT, but its Signal dependency (`libsignal`) has a GPLv3 license; kept strictly in server-side `apps/wa-gateway` (never bundled in `apps/web`).
- New env vars for `apps/wa-gateway` & Edge Functions: `WA_AUTH_ENC_KEY`, `OTP_HMAC_SECRET`, `GATEWAY_ID`, `MAX_SESSIONS`, `LOG_LEVEL`, `WA_PLATFORM_SESSION_ENABLED`, `WA_KILL_SWITCH`.
- Git push to `https://github.com/GeniousSonu/tillivo.git` returned 403 for local credential `sahinur-islam`.

## 8. Session log (newest first)

Format: date, who, what was done, what is next, anything the next agent must know.

- 2026-12-09 | antigravity | Done: Part A (single-flight auth refresh via Web Locks, IndexedDB auth storage, proactive refresh, transient-error guard, `device_sessions` 15d/7d/90d sliding policy, Settings > Account > Logged-in devices & Staff login duration), Part B (WebAuthn passkeys `webauthn_credentials`/`webauthn_challenges`, 5 Edge Functions, `LockScreen` offline P-256 unlock preserving cart, `PasskeyPromptCard`), Part C (`barcode-detector` self-hosted `/scan/zxing_reader.wasm` in `scannerWorker.ts`, `CameraManager` leak-tracked state machine, GS1 checksum + 2-read confirm, `variants.barcode_norm` migration + Dexie v8, keyboard-wedge `useScannerGun`, `BillPage` "Scan next", Settings Scanner check, `bench:scan` 100% accuracy). | Next: Apply `20261209000001..03` migrations & passkey Edge Functions to live Supabase `lbjmacztqjsubvqxkont` per `docs/MANUAL_STEPS.md`. | Notes: All quality gates, 408 RLS matrix, sync contract, schema audit, and Playwright E2E suites pass.

- 2026-12-09 | antigravity | Done: Autonomous QA (`docs/QA/QA_REPORT.md`, `TEST_MATRIX.md` 28/28 pass, `BUGS.md` 6 fixed incl. `BUG-002` `staffRepo` `metaDb`, `BUG-003` `billRepo.verifyApproverPin` `metaDb`, `BUG-004` mobile cashier `/more` logout, `BUG-005` 48px touch targets, `BUG-007` `on-accent` white text on `#702BC5` buttons; 25/25 Playwright E2E pass, 408 RLS matrix assertions pass). | Next: Apply `20261208000007_business_vocab.sql` to live Supabase `lbjmacztqjsubvqxkont`, check GitHub Actions billing/secrets, and run real-device Android checks per `docs/MANUAL_STEPS.md`. | Notes: Annotated tag `qa-pass-20261209` pushed to `origin`.
- 2026-12-08 | antigravity | Done: Implemented on-device Label Reader (`tesseract.js` self-hosted under `/ocr/`, `parseLabel`, `extractDominantColors`, `business_vocab` synced table + RLS matrix 408 assertions, `LiveLabelCameraModal`, `ProductFormPage` suggestions/same-model-new-size/dominant-color chips, `Settings > Label reader`, 4-lang i18n, `bench:ocr`, and `e2e/label-reader.spec.ts`). | Next: Apply `20261208000007_business_vocab.sql` to live Supabase `lbjmacztqjsubvqxkont` (MCP timed out) and run real-device shoe-box label checks per `docs/MANUAL_STEPS.md`. | Notes: 100% on-device OCR; zero text/image telemetry leaves device.
- 2026-12-08 | antigravity | Done: Implemented product photos (`product_images`, `storage_usage`, `product-images` bucket, `image_upload_url`/`image_confirm`/`image_cleanup` Edge Functions, `ImageStore`/`SupabaseImageStore`, shared `camera.ts`, Web Worker `imageWorker.ts` 1:1 crop/WebP/JPEG/EXIF-strip/SHA-256 dedup, `LivePhotoCameraModal`, `ProductThumbnail`, `Settings > Storage`, Workbox `CacheFirst` SW cache, `smoke:images`, 384-case RLS matrix, E2E). | Next: Low-end Android manual camera/memory verification per `docs/MANUAL_STEPS.md`. | Notes: `SupabaseImageStore` is swappable to R2/Cloudinary via `ImageStore` interface.
- 2026-12-07 | antigravity | Done: M16 WhatsApp automation & OTP (Baileys 7.1.1 gateway, encrypted auth state, OTP Edge Functions, PWA UI, fallbacks, RLS/unit/E2E tests). | Next: Deploy apps/wa-gateway & link shop phone per docs/MANUAL_STEPS.md. | Notes: All automated tests pass without a real WhatsApp account via FakeTransport.
- 2026-12-07 | antigravity | Done: M0 monorepo, shared money/coin logic + tests, Vite PWA shell, i18n (en/hi/bn/or), ESLint/Prettier/Vitest/Playwright/CI. | Next: Align DESIGN.md tokens & self-hosted fonts, add MANUAL_STEPS.md, then execute M1-M15. | Notes: Docker available for local Postgres RLS testing.
