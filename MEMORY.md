# MEMORY: Project Context for Agents

Read this file at the start of every session. Update it at the end of every session. Keep it short and factual. Facts only, no opinions.

---

## 1. Project snapshot

- **Name:** ShopSathi (working name, may change)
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
| 1   | Final name and logo                        | Keep "ShopSathi"                   | 2026-12-07 |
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

- Phase: Autonomous build M0 -> M15
- Last completed milestone: M15 + Final Verification (all M0–M15 complete)
- Current milestone: Complete (ready for GitHub push & manual Supabase/Cloudflare/hardware steps in `docs/MANUAL_STEPS.md`)
- Blockers: `git push` to `origin main` failed with HTTP 403 (`sahinur-islam` lacks permission on `GeniousSonu/shopsathi.git`); will retry or document at FINAL STEP.
- Preview URL: pending manual Cloudflare Pages setup

## 7. Known issues and risks

- Web Bluetooth printing varies by printer model; needs real-device testing.
- Bengali/Odia printing likely needs bitmap rendering.
- Supabase free projects pause when idle; keep-alive Worker required.
- Offline double redemption of coins can cause overdraft (accepted, flagged).
- AI-written Hindi/Bengali/Odia text needs native-speaker review.
- Git push to `https://github.com/GeniousSonu/shopsathi.git` returned 403 for local credential `sahinur-islam`.

## 8. Session log (newest first)

Format: date, who, what was done, what is next, anything the next agent must know.

- 2026-12-07 | antigravity | Done: M0 monorepo, shared money/coin logic + tests, Vite PWA shell, i18n (en/hi/bn/or), ESLint/Prettier/Vitest/Playwright/CI. | Next: Align DESIGN.md tokens & self-hosted fonts, add MANUAL_STEPS.md, then execute M1-M15. | Notes: Docker available for local Postgres RLS testing.
