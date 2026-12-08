# Tillivo — Design System Specification (`DESIGN.md`)

> **Status:** Implementation-ready specification for Milestone M14.
> **Scope:** Phone-first (360px portrait) offline-first PWA for small Indian shops across English (`en`), Hindi (`hi`), Bengali (`bn`), and Odia (`or`).
> **Core Rule:** Flat solid colours only. Zero gradients, zero glass/blur, zero decorative blobs. Money is the hero of every screen.

---

## 1. Design Principles

1. **Money is the hero.** Totals, line prices, and coin balances are the largest, highest-contrast elements on billing and summary screens, always rendered in tabular lining numerals with Indian grouping (`₹1,23,456`).
   - _Reference says:_ Reference 2 places small muted labels above large bold values. _We do instead:_ Keep that exact hierarchy and enforce `font-variant-numeric: tabular-nums lining-nums` everywhere money appears.
2. **One primary action per screen, in the thumb zone.** Every flow screen has a single primary CTA (52px tall) pinned at the bottom within thumb reach.
   - _Reference says:_ Reference 1 and 3 anchor a full-width CTA at the bottom. _We do instead:_ Pin the sticky total + 52px primary CTA above safe-area insets on every billing/form step.
3. **Icons plus words, always.** First-time shop boys and multi-script users never guess what an icon means.
   - _Reference says:_ Some mobile apps use icon-only action buttons. _We do instead:_ Pair every meaningful icon with a visible i18n text label (only universal dismiss `×` in a modal header may omit text, with `aria-label`).
4. **Flat, solid, calm surfaces.** Trust comes from crisp 1px borders and clean contrast, not visual effects.
   - _Reference says:_ Reference 3 uses an orange-yellow gradient header and glowing button; Reference 2 uses floating overlapping cards. _We do instead:_ Flat solid fills (`#FFFFFF` cards on `#F4F6F8` or `#FAF8F5` canvas) with 1px borders and max 3 light elevation levels.
5. **No decoration that slows down a ₹7,000 Android phone.**
   - _Reference says:_ Reference 1 has a login cartoon illustration; Reference 2 has 3D tiles and blob shapes. _We do instead:_ Omit hero illustrations entirely; use at most a single 1-colour line icon (≤ 2 KB SVG) for empty states.
6. **Status never relies on colour alone.** Every state chip (sync, stock, bill, coins, WhatsApp) combines **icon + text + semantic colour**.
7. **Built for 40% text expansion.** Hindi, Bengali, and Odia strings are longer and taller than English. Labels wrap up to 2 lines cleanly; money never wraps or truncates.
8. **Never block a sale on network or hardware.** Offline, stale WhatsApp gateway, denied camera, or disconnected printer always degrade gracefully in-place (manual barcode entry, PDF share, `wa.me`, Manager PIN).
9. **Semantic tokens only.** Components never reference hex codes or raw scales; switching between Direction A and Direction B is a single `data-theme` attribute change.
10. **Honest, plain-language microcopy.** Short sentences telling the user what happened and what to tap next (e.g., _"Check your own UPI app, then tap Payment received"_).

---

## 2. Reference Analysis

| Reference                                                   | What We Took                                                                                                                                                                                                                                                                             | What We Rejected                                                                                                            |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| **Ref 1: ISP Billing (Teal)**                               | Calm single-hue teal brand confidence; clean welcome + 2-field login; header tabs; list rows with circular avatar, ID/sub-line, and coloured status chip; full-width bottom CTA.                                                                                                         | Cartoon login illustration (too decorative, adds weight); tiny low-contrast sub-lines and chips below 13px/AA.              |
| **Ref 2: Billing Details / Payment History (Blue & White)** | Crisp white rounded cards on a lightly tinted canvas; label-above-bold-value stat hierarchy; "Next payment" summary card; payment history row layout (avatar, name, status chip, right-aligned amount + method meta); payment detail key-value grid; bottom nav active pill behind icon. | Floating overlapping header cards; glassy blurs; 3D app-icon tiles; decorative background blobs; sub-AA grey metadata text. |
| **Ref 3: Account / Login / OTP (Orange)**                   | Generous rounded inputs with leading icon; full-width bottom CTA; 6-box OTP/PIN digit input with large numerals and _"Resend in 20 sec"_ helper; label-above-field clarity; big heading + 1-line helper.                                                                                 | Orange-yellow gradient header and glowing gradient buttons (violates PRD flat-surface rule).                                |

---

## 3. Brand Personality and Voice

- **Personality:** Calm, dependable, matter-of-fact — like a seasoned munim (accountant) with a fast digital register. Never playful, never pushy, never robotic.
- **Voice Rules:** Action-first verbs, max 6–10 words per helper, no jargon ("syncing" -> "Saving to cloud", "authentication failed" -> "Wrong PIN. 4 tries left.").

### Sample English Microcopy (10 Common Situations)

1. **Login helper:** _"Sign in with your shop code and 6-digit PIN."_
2. **Empty cart:** _"Scan a barcode or tap an item to start."_
3. **Barcode not found:** _"Code not in this shop. Add it as a new item?"_
4. **Discount approval needed:** _"15% discount needs a manager PIN to continue."_
5. **UPI manual confirmation:** _"Check your own UPI app, then tap Payment received."_
6. **Offline indicator:** _"Offline · 3 bills saved on this phone"_
7. **WhatsApp OTP fallback:** _"WhatsApp is offline. Use Manager PIN to approve coins."_
8. **Low stock alert:** _"3 items are running low. Tap to restock."_
9. **Bill saved (Done):** _"Bill saved. Send receipt or start next bill."_
10. **Destructive void confirm:** _"Void bill SHO-D1-000123? Stock and coins will be reversed."_

---

## 4. Typography

### 4.1 Latin & Numeral Font Evaluation

| Candidate                                                                           | Type                                 | ₹ (U+20B9) & Tabular Lining Numerals                                                                                                                                 | Assessment                                                                                                                |
| ----------------------------------------------------------------------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| **Inter** _(Recommended Free Primary)_                                              | Free (SIL OFL 1.1)                   | Verified `₹` + native `tnum` & `lnum` features; crisp 400–700 variable `woff2`.                                                                                      | Neutral, tall x-height, engineered for small UI labels and dense numeric tables on Android LCDs. Zero licensing friction. |
| **IBM Plex Sans** _(Free Backup)_                                                   | Free (SIL OFL 1.1)                   | Verified `₹` + `tnum` `lnum`; already proven in M0–M13.                                                                                                              | Slightly more technical/industrial; clean fallback if variable Inter subsetting is deferred.                              |
| **Plus Jakarta Sans / DM Sans / Manrope / Figtree / Geist / Public Sans**           | Free (OFL)                           | `Plus Jakarta Sans` & `Manrope` have geometric warmth; `Public Sans` is utilitarian.                                                                                 | Inter wins on Indic pairing neutrality and numeral legibility at 13–14px.                                                 |
| **Suisse Int'l / Graphik / Söhne / GT America / Aeonik / Circular / Neue Montreal** | Paid / Licensed _(OWNER TO CONFIRM)_ | **Suisse Int'l** (Swiss Typefaces) and **Graphik** (Commercial Type) offer crisp tabular numerals and neutral Swiss proportions matching Anek/Noto Indic companions. | Best paid upgrade if owner holds a valid PWA/web-embedding WOFF2 license for `Suisse Int'l` or `Graphik`.                 |

### 4.2 Indic Script Companion Evaluation

- **Primary Indic Choice (Free, Matched Variable System): Anek Family** (`Anek Devanagari`, `Anek Bangla`, `Anek Odia` — SIL OFL 1.1). Designed specifically as a harmonized multi-script system with matching stroke modulation and variable weight (400–700).
- **Guaranteed Fallback: Noto Sans Family** (`Noto Sans Devanagari`, `Noto Sans Bengali`, `Noto Sans Oriya` — SIL OFL 1.1), already referenced in PRD §12.
- **Licensed Indic Option (`OWNER TO CONFIRM`):** If the owner holds a commercial Indic UI family with full Devanagari/Bengali/Odia coverage, it may replace Anek/Noto in `fonts.css`; do not assume it exists until confirmed.

### 4.3 Font Stack & `@font-face` Delivery

```css
:root {
  --font-latin: 'Inter';
  --font-indic:
    'Anek Devanagari', 'Anek Bangla', 'Anek Odia', 'Noto Sans Devanagari', 'Noto Sans Bengali',
    'Noto Sans Oriya';
  --font-sans: var(--font-latin), var(--font-indic), system-ui, -apple-system, sans-serif;
  --font-mono: 'Inter', ui-monospace, SFMono-Regular, monospace;
}
```

- **How `unicode-range` works:** Each `@font-face` rule declares `font-display: swap` and a script-specific `unicode-range` (`U+0000-00FF, U+20B9` for Latin + `₹`, `U+0900-097F` for Devanagari, `U+0980-09FF` for Bengali, `U+0B00-0B7F` for Odia). The browser downloads/reads only the script glyphs rendered on screen, while keeping all 4 subsets precached in Workbox for offline use.
- **Money & ₹ guarantee:** `₹` (`U+20B9`) is explicitly included in the Latin subset so currency symbols and digits always come from the same font (`--font-latin`) with `font-variant-numeric: tabular-nums lining-nums;`.
- **Per-script line-height:** `:lang(hi)`, `:lang(bn)`, and `:lang(or)` apply `--lh-body-indic: 1.6` (vs `1.45` Latin), disable `letter-spacing` (`0`), disable `text-transform: uppercase`, and disallow `font-style: italic` so matras/vowel signs never clip.
- **Payload budget (self-hosted WOFF2, weights 400–700):**
  - Latin (`Inter` subset): ~85 KB
  - Devanagari (`Anek Devanagari` / `Noto`): ~120 KB
  - Bengali (`Anek Bangla` / `Noto`): ~135 KB
  - Odia (`Anek Odia` / `Noto`): ~115 KB
  - **Total precached font payload:** ~455 KB (within 150 KB/script target; loaded on-demand per script, cached once).

### 4.4 Type Scale (Mobile-First, 360px)

| Token                  | Size (px / rem)  | Weight | Line Height (Latin) | Line Height (Indic) | Use                                                        |
| ---------------------- | ---------------- | ------ | ------------------- | ------------------- | ---------------------------------------------------------- |
| `--text-display-money` | 32px / 2rem      | 700    | 38px (1.19)         | 42px (1.31)         | Hero bill total, dashboard today sales                     |
| `--text-h1`            | 22px / 1.375rem  | 700    | 28px (1.27)         | 32px (1.45)         | Screen titles                                              |
| `--text-h2`            | 18px / 1.125rem  | 600    | 24px (1.33)         | 28px (1.56)         | Section headers, card titles                               |
| `--text-h3`            | 16px / 1rem      | 600    | 22px (1.38)         | 25px (1.56)         | Sub-headers, row titles                                    |
| `--text-body-lg`       | 18px / 1.125rem  | 400    | 26px (1.44)         | 28px (1.56)         | Large numeric inputs, cash tendered                        |
| `--text-body`          | 16px / 1rem      | 400    | 23px (1.44)         | 25px (1.56)         | Default body copy (minimum 16px)                           |
| `--text-body-sm`       | 14px / 0.875rem  | 400    | 20px (1.43)         | 22px (1.57)         | Secondary descriptions, meta                               |
| `--text-label`         | 14px / 0.875rem  | 500    | 20px (1.43)         | 22px (1.57)         | Input labels, chip text, compact buttons                   |
| `--text-button`        | 16px / 1rem      | 600    | 20px (1.25)         | 24px (1.50)         | Primary 52px CTA buttons                                   |
| `--text-caption`       | 13px / 0.8125rem | 400    | 18px (1.38)         | 20px (1.54)         | Hints, timestamps (14px min for Indic captions)            |
| `--text-money`         | 20px / 1.25rem   | 700    | 24px (1.20)         | 26px (1.30)         | Stat card values, line totals (`tabular-nums lining-nums`) |

### 4.5 Font Licensing and Delivery

- **Location:** Self-hosted WOFF2 files live in `apps/web/src/assets/fonts/`. Never load fonts from Google Fonts or any CDN at runtime.
- **Documentation:** Maintain `apps/web/src/assets/fonts/LICENSE-NOTES.md` recording: font family, licence holder, licence type (SIL OFL vs commercial), and allowed domains/apps (`*.pages.dev`, PWA offline cache).
- **Paid font safeguard (`OWNER TO CONFIRM`):** Commercial/paid font files (e.g., `Suisse Int'l`, `Graphik`) **MUST NOT** be committed to a public GitHub repository. If a paid font is chosen, either keep the repository private or inject the WOFF2 files at CI build time from an encrypted private bucket/secret, and confirm the licence explicitly permits **web embedding + self-hosting + offline PWA caching**.

---

## 5. Colour System

Two complete flat-colour directions are defined below. **Direction A ("Bazaar Teal") is recommended** for its calm, money-trustworthy clarity across bright outdoor shop counters.

### 5.1 Direction A — "Bazaar Teal" _(Recommended)_

| Step    | Brand (Teal) | Neutral (Slate) | Success   | Warning   | Danger    | Info      | Coin (Gold) |
| ------- | ------------ | --------------- | --------- | --------- | --------- | --------- | ----------- |
| **50**  | `#F0FDFA`    | `#F8FAFC`       | `#F0FDF4` | `#FFFBEB` | `#FEF2F2` | `#EFF6FF` | `#FFFBEB`   |
| **100** | `#CCFBF1`    | `#F4F6F8`       | `#DCFCE7` | `#FEF3C7` | `#FEE2E2` | `#DBEAFE` | `#FEF3C7`   |
| **200** | `#99F6E4`    | `#E2E8F0`       | `#BBF7D0` | `#FDE68A` | `#FECACA` | `#BFDBFE` | `#FDE68A`   |
| **300** | `#5EEAD4`    | `#CBD5E1`       | `#86EFAC` | `#FCD34D` | `#FCA5A5` | `#93C5FD` | `#FCD34D`   |
| **400** | `#2DD4BF`    | `#94A3B8`       | `#4ADE80` | `#FBBF24` | `#F87171` | `#60A5FA` | `#F59E0B`   |
| **500** | `#14B8A6`    | `#64748B`       | `#22C55E` | `#D97706` | `#EF4444` | `#3B82F6` | `#D97706`   |
| **600** | `#0F766E`    | `#475569`       | `#16A34A` | `#B45309` | `#DC2626` | `#2563EB` | `#B45309`   |
| **700** | `#115E59`    | `#334155`       | `#166534` | `#92400E` | `#B91C1C` | `#1D4ED8` | `#92400E`   |
| **800** | `#134E4A`    | `#1E293B`       | `#14532D` | `#78350F` | `#991B1B` | `#1E40AF` | `#78350F`   |
| **900** | `#042F2E`    | `#0F172A`       | `#052E16` | `#451A03` | `#7F1D1D` | `#1E3A8A` | `#451A03`   |
| **950** | `#022221`    | `#020617`       | `#031D0E` | `#2D1002` | `#450A0A` | `#172554` | `#2D1002`   |

### 5.2 Direction B — "Ink and Vermilion" _(Alternative)_

| Step    | Action (Vermilion) | Neutral (Warm Zinc) | Success   | Warning   | Danger    | Info      | Coin (Gold) |
| ------- | ------------------ | ------------------- | --------- | --------- | --------- | --------- | ----------- |
| **50**  | `#FFF7ED`          | `#FAF8F5`           | `#F0FDF4` | `#FFFBEB` | `#FEF2F2` | `#EFF6FF` | `#FFFBEB`   |
| **100** | `#FFEDD5`          | `#F0ECE6`           | `#DCFCE7` | `#FEF3C7` | `#FEE2E2` | `#DBEAFE` | `#FEF3C7`   |
| **200** | `#FED7AA`          | `#E4E4E7`           | `#BBF7D0` | `#FDE68A` | `#FECACA` | `#BFDBFE` | `#FDE68A`   |
| **300** | `#FDBA74`          | `#D4D4D8`           | `#86EFAC` | `#FCD34D` | `#FCA5A5` | `#93C5FD` | `#FCD34D`   |
| **400** | `#FB923C`          | `#A1A1AA`           | `#4ADE80` | `#FBBF24` | `#F87171` | `#60A5FA` | `#F59E0B`   |
| **500** | `#EA580C`          | `#71717A`           | `#22C55E` | `#D97706` | `#EF4444` | `#3B82F6` | `#D97706`   |
| **600** | `#C2410C`          | `#52525B`           | `#16A34A` | `#B45309` | `#DC2626` | `#2563EB` | `#B45309`   |
| **700** | `#9A3412`          | `#3F3F46`           | `#166534` | `#92400E` | `#B91C1C` | `#1D4ED8` | `#92400E`   |
| **800** | `#7C2D12`          | `#27272A`           | `#14532D` | `#78350F` | `#991B1B` | `#1E40AF` | `#78350F`   |
| **900** | `#431407`          | `#18181B`           | `#052E16` | `#451A03` | `#7F1D1D` | `#1E3A8A` | `#451A03`   |
| **950** | `#2A0B03`          | `#09090B`           | `#031D0E` | `#2D1002` | `#450A0A` | `#172554` | `#2D1002`   |

### 5.3 Semantic Token Mapping

| Semantic Token                                        | Direction A ("Bazaar Teal")       | Direction B ("Ink & Vermilion")   | Role                                   |
| ----------------------------------------------------- | --------------------------------- | --------------------------------- | -------------------------------------- |
| `--bg-app`                                            | `#F4F6F8` (neutral-100)           | `#FAF8F5` (neutral-50)            | Page canvas                            |
| `--bg-surface`                                        | `#FFFFFF`                         | `#FFFFFF`                         | Cards, inputs, nav bar                 |
| `--bg-surface-raised`                                 | `#FFFFFF`                         | `#FFFFFF`                         | Sheets, dialogs                        |
| `--bg-muted`                                          | `#E2E8F0` (neutral-200)           | `#F0ECE6` (neutral-100)           | Subtle pill fills, disabled surfaces   |
| `--border-subtle`                                     | `#E2E8F0` (neutral-200)           | `#E4E4E7` (neutral-200)           | Dividers, card outlines                |
| `--border-strong`                                     | `#64748B` (neutral-500)           | `#71717A` (neutral-500)           | Input borders, high-contrast outlines  |
| `--text-primary`                                      | `#0F172A` (neutral-900)           | `#18181B` (neutral-900)           | Headings, money totals, body           |
| `--text-secondary`                                    | `#334155` (neutral-700)           | `#3F3F46` (neutral-700)           | Labels, list subtitles                 |
| `--text-muted`                                        | `#475569` (neutral-600)           | `#52525B` (neutral-600)           | Captions, placeholders, hints          |
| `--text-on-brand`                                     | `#FFFFFF`                         | `#FFFFFF`                         | Text on primary CTA                    |
| `--action-primary`                                    | `#0F766E` (brand-600)             | `#C2410C` (action-600)            | Primary CTA fill, active nav pill text |
| `--action-primary-hover`                              | `#115E59` (brand-700)             | `#9A3412` (action-700)            | Primary CTA hover                      |
| `--action-primary-pressed`                            | `#134E4A` (brand-800)             | `#7C2D12` (action-800)            | Primary CTA active/pressed             |
| `--action-disabled`                                   | `#CBD5E1` (neutral-300)           | `#E4E4E7` (neutral-200)           | Disabled button background             |
| `--focus-ring`                                        | `#0F766E` (brand-600)             | `#C2410C` (action-600)            | 2px focus outline                      |
| `--success-bg` / `--success-text` / `--success-solid` | `#DCFCE7` / `#166534` / `#16A34A` | `#DCFCE7` / `#166534` / `#16A34A` | Completed, synced, paid                |
| `--warning-bg` / `--warning-text` / `--warning-solid` | `#FEF3C7` / `#92400E` / `#D97706` | `#FEF3C7` / `#92400E` / `#D97706` | Low stock, offline, approval           |
| `--danger-bg` / `--danger-text` / `--danger-solid`    | `#FEE2E2` / `#B91C1C` / `#DC2626` | `#FEE2E2` / `#B91C1C` / `#DC2626` | Void, error, out of stock, udhaar due  |
| `--info-bg` / `--info-text` / `--info-solid`          | `#DBEAFE` / `#1D4ED8` / `#2563EB` | `#DBEAFE` / `#1D4ED8` / `#2563EB` | Syncing, held bill, informational      |
| `--coin-bg` / `--coin-text` / `--coin-solid`          | `#FEF3C7` / `#92400E` / `#D97706` | `#FEF3C7` / `#92400E` / `#D97706` | Loyalty coins earned/balance           |
| `--overlay-scrim`                                     | `rgba(15, 23, 42, 0.45)`          | `rgba(24, 24, 27, 0.45)`          | Modal/sheet backdrop                   |

### 5.4 Verified WCAG AA Contrast Table (Numerically Computed)

| Foreground / Background Pair                      | Direction A Ratio | Direction B Ratio | Requirement   | Status |
| ------------------------------------------------- | ----------------- | ----------------- | ------------- | ------ |
| `--text-primary` on `--bg-app`                    | **16.48:1**       | **16.71:1**       | 4.5:1 (AA)    | Pass   |
| `--text-primary` on `--bg-surface`                | **17.85:1**       | **17.72:1**       | 4.5:1 (AA)    | Pass   |
| `--text-secondary` on `--bg-surface`              | **10.35:1**       | **10.44:1**       | 4.5:1 (AA)    | Pass   |
| `--text-muted` on `--bg-surface`                  | **7.58:1**        | **7.73:1**        | 4.5:1 (AA)    | Pass   |
| `--text-muted` on `--bg-muted`                    | **6.15:1**        | **6.57:1**        | 4.5:1 (AA)    | Pass   |
| `--text-on-brand` on `--action-primary`           | **5.47:1**        | **5.18:1**        | 4.5:1 (AA)    | Pass   |
| `--text-on-brand` on `--action-primary-hover`     | **7.58:1**        | **7.31:1**        | 4.5:1 (AA)    | Pass   |
| `--action-primary` on `--bg-surface`              | **5.47:1**        | **5.18:1**        | 4.5:1 (AA)    | Pass   |
| `--brand-700` on `--brand-50` (active pill)       | **5.25:1**        | **6.88:1**        | 4.5:1 (AA)    | Pass   |
| `--success-text` on `--success-bg`                | **6.49:1**        | **6.49:1**        | 4.5:1 (AA)    | Pass   |
| `--warning-text` on `--warning-bg`                | **6.37:1**        | **6.37:1**        | 4.5:1 (AA)    | Pass   |
| `--danger-text` on `--danger-bg`                  | **5.30:1**        | **5.30:1**        | 4.5:1 (AA)    | Pass   |
| `--info-text` on `--info-bg`                      | **5.49:1**        | **5.49:1**        | 4.5:1 (AA)    | Pass   |
| `--coin-text` on `--coin-bg`                      | **6.37:1**        | **6.37:1**        | 4.5:1 (AA)    | Pass   |
| `--border-strong` on `--bg-surface` (UI boundary) | **4.76:1**        | **4.83:1**        | 3.0:1 (AA UI) | Pass   |
| `--focus-ring` on `--bg-surface` (UI focus)       | **5.47:1**        | **5.18:1**        | 3.0:1 (AA UI) | Pass   |

### 5.5 Domain Status Colours (Icon + Word + Colour)

- **Sync:** `Synced` (CheckCircle + `--success-*`), `Syncing` (RefreshCw + `--info-*`), `Offline (N pending)` (WifiOff + `--warning-*`).
- **Bill:** `Completed` (Check + `--success-*`), `Void` (Ban + `--danger-*`), `Held` (PauseCircle + `--info-*`).
- **Stock:** `In stock` (PackageCheck + `--success-*`), `Low stock` (AlertTriangle + `--warning-*`), `Out of stock` (XCircle + `--danger-*`), `Negative stock` (AlertOctagon + `--danger-*`).
- **Money:** `Paid` (CheckCircle + `--success-*`), `Credit due (udhaar)` (Clock + `--danger-*`), `Refund` (RotateCcw + `--info-*`).
- **Coins:** `Earned (+N)` (Coins + `--coin-*`), `Redeemed (-N)` (Coins + `--info-*`), `Reversed` (RotateCcw + `--warning-*`), `Overdraft flag` (AlertTriangle + `--danger-*`).
- **Other:** `Demo data` banner (Sparkles/Info + `--warning-*`), `Needs approval` (ShieldAlert + `--warning-*`).
- **60 / 30 / 10 Rule:** 60% `--bg-app` / `--bg-surface`, 30% `--text-*` / `--border-*`, 10% `--action-primary` / semantic chips. Never place two primary-filled buttons on the same viewport.

---

## 6. Spacing, Radius, Elevation, Borders, Motion, Z-Index, Breakpoints, Icons

- **Spacing (4px base):** `--space-1: 4px`, `--space-2: 8px`, `--space-3: 12px`, `--space-4: 16px` (page gutter), `--space-5: 20px`, `--space-6: 24px`, `--space-8: 32px`, `--space-10: 40px`, `--space-12: 48px`, `--space-16: 64px`. Card padding: `16px`. List row min-height: `64px`.
- **Radius:** `--radius-input: 14px`, `--radius-button: 14px` (consistent rounded rectangle across buttons and inputs so forms and CTAs align cleanly; pill `9999px` reserved for chips/avatars/bottom-bar "Scan" FAB), `--radius-card: 16px`, `--radius-sheet: 24px` (top-left & top-right corners only), `--radius-full: 9999px` (chips, avatars).
- **Elevation (border-first, max 3 levels, zero blur):**
  - `--shadow-0`: `none` (default cards & rows; rely on 1px `--border-subtle`)
  - `--shadow-1`: `0 1px 2px rgba(15, 23, 42, 0.06)` (sticky bottom bar / floating Scan button)
  - `--shadow-2`: `0 8px 24px rgba(15, 23, 42, 0.14)` (bottom sheets & modal dialogs only)
- **Borders:** Default `1px solid var(--border-subtle)`, Input `1px solid var(--border-strong)`, Focus `2px solid var(--focus-ring)` with `outline-offset: 2px`, Error `1.5px solid var(--danger-solid)`.
- **Motion:**
  - Durations: `--dur-instant: 0ms`, `--dur-fast: 120ms` (button press `scale(0.98)`), `--dur-base: 200ms` (bottom sheet slide-up, toast enter), `--dur-slow: 300ms`.
  - Easing: `cubic-bezier(0.2, 0, 0, 1)`.
  - Never animate: layout widths/heights, list scroll, tabular numbers, or gradients.
  - `prefers-reduced-motion: reduce`: set all durations to `0ms`, disable `scale(0.98)` and PIN shake, replace slide-up with instant swap.
- **Z-Index Scale:** `base: 0`, `sticky: 10` (bottom bar / top bar), `fab: 20` (Scan button), `sheet: 40` (bottom sheets), `modal: 50` (approval/confirm), `toast: 60`, `scanner: 70` (full-screen camera).
- **Breakpoints & Safe Areas:** `360px` (primary base), `480px` (large phone), `768px` (centered `max-w-[560px]` container). Bottom nav and sticky bottom bars pad with `padding-bottom: calc(12px + env(safe-area-inset-bottom))`.
- **Iconography:** **Lucide React** (`lucide-react`, MIT license), tree-shaken named imports only. Stroke width `1.75` (default) to `2` (primary CTAs). Sizes: `20px` (inline/chips/inputs), `24px` (nav/buttons), `28px` (Scan FAB/Done hero). Every important icon MUST have a visible text label.
- **Haptics & Sound (Spec):** On barcode scan success, trigger `navigator.vibrate?.(40)` and a short 880 Hz Web Audio beep (80 ms, muted if user disables sound in Settings).

---

## 7. Components

### 1. Button

- **Variants:** `primary` (`--action-primary` fill, `--text-on-brand`), `secondary` (`--bg-surface`, `1px solid --border-strong`, `--text-primary`), `tertiary/ghost` (transparent, `--action-primary` text), `destructive` (`--danger-solid` fill, white text), `pill-cta` (full-pill `9999px` with trailing arrow icon for major bottom flow bars, flat solid fill).
- **Sizes:** `52px` height (default/primary, `16px` font-weight 600, full-width at bottom), `44px` height (`compact`, only inside dense rows/headers).
- **States:** Default, Hover (`--action-primary-hover`), Pressed (`scale(0.98)`), Focus (2px `--focus-ring`), Disabled (`--action-disabled` fill, `--text-muted`), Loading (inline spinner beside label; label stays visible).
- **A11y:** Native `<button type="button|submit">`, `aria-busy="true"` when loading. _Do:_ keep label ≤ 3 words. _Don't:_ use icon-only primary buttons.

### 2. Quick-Sell Tile & Floating Scan Button

- **Quick-Sell Tile:** `min-height: 76px`, `--bg-surface`, `1px solid --border-subtle`, `--radius-card`, icon/initials + 2-line item name + right/bottom `--text-money` price.
- **Floating Scan Button:** Most prominent control on Bill/Items: `56px` height, `--radius-full`, `--action-primary` fill, white `ScanBarcode` icon (24px) + _"Scan"_ label, `--shadow-1`, bottom-right or centered above sticky total bar.
- **States & A11y:** `aria-label="Scan barcode"`, 48px+ hit target, keyboard-focusable.

### 3. Form Inputs (Text, Phone, Search, Amount, Password, Select, Textarea)

- **Anatomy:** Label above (`--text-label`, never placeholder-only) → `52px` input box (`--radius-input`, `1px solid --border-strong`) → optional helper or inline error (`aria-describedby`).
- **Specializations:** Phone (`+91` fixed prefix, `inputMode="tel"`, 10-digit Indian format), Search (leading `Search` icon + clear `×` button), Amount (`₹` prefix, `inputMode="decimal"`, `--text-body-lg` right-aligned tabular), Password (trailing show/hide toggle with visible text/aria-label), Select (Radix Select or styled native `<select>` 52px), Textarea (`min-height: 88px`).
- **States:** Default, Focus (2px `--focus-ring`), Error (1.5px `--danger-solid` + error text), Disabled (`--bg-muted`).

### 4. PIN / OTP Input (6 Boxes)

- **Anatomy:** 6 square/rounded boxes (`48px × 52px`, `--radius-input`), large centered tabular digit (`22px` bold), masked (`•`) for PINs or visible digits for OTP, auto-advance on digit entry, paste support for 6-digit codes, _"Resend in 60s"_ / _"Use Manager PIN instead"_ helper below.
- **States:** Active box gets 2px `--focus-ring`; error state shows `--danger-solid` border + horizontal nudge (disabled under `prefers-reduced-motion`).
- **A11y:** Single accessible label (`aria-label="6-digit PIN"`) or labeled group; supports Backspace and arrow keys.

### 5. Stepper, Segmented Control, Switch, Checkbox, Radio

- **Stepper:** `[-]` `qty` `[+]` with `48px × 48px` `-` and `+` buttons (`--border-strong`), centered tabular quantity.
- **Segmented Control (Radix ToggleGroup / Tabs):** `Cash | UPI | Credit` or `₹ | %`, `48px` container (`--bg-muted`), active segment `--bg-surface` + `--shadow-1` + `--text-primary`.
- **Switch / Checkbox / Radio (Radix Switch / Checkbox / RadioGroup):** Wrapped in a `48px` min-height row with full-row tap target.

### 6. Chips & Badges

- **Status Chip:** `24px–28px` height, `--radius-full`, soft semantic bg + dark semantic text + 14px leading icon + label. Never colour alone.
- **Count Badge:** `20px` min-width pill for held bills / cart count.
- **Demo Data Banner:** Full-width top strip (`--warning-bg`, `--warning-text`) _"Demo data · expires in 7 days"_.
- **Sync Indicator:** Top-bar compact chip: `Synced` / `Syncing` / `Offline (N)`.

### 7. Cards (Surface, Summary Stat, List Row, Empty State)

- **Surface Card:** `--bg-surface`, `1px solid --border-subtle`, `--radius-card` (16px), `16px` padding.
- **Summary Stat Card (Ref 2):** Small `--text-secondary` label above large `--text-display-money` value, optional status delta chip.
- **List Row Card (Ref 1 & 2):** `min-height: 64px`, circular `40px` avatar/initials, 2-line title + subtitle on left, right-aligned `--text-money` amount + status/method meta underneath.
- **Empty State Card:** Centered 1-colour line icon (32px), 1-line plain message, 1 primary/secondary action button.

### 8. Lists (Product, Cart Line, Customer, Payment History, Ledger)

- **Product Row:** Name, size/colour chip, selling price (`--text-money`), stock badge.
- **Cart Line:** Name, size/colour, MRP struck-through (`--text-muted`), selling price, line discount chip, 48px `- / +` stepper, `Remove` icon+label or accessible button.
- **Ledger Row (Coins / Udhaar):** Date/note + signed amount (`+10` in `--coin-text` or `-₹500` in `--danger-text`), **always** showing `+` or `-` sign alongside colour.

### 9. Navigation (Top App Bar, Bottom Nav, Tabs, Business Switcher)

- **Top App Bar:** `56px` height, `--bg-surface`, bottom `1px --border-subtle`, business switcher button left (chevron + shop name), sync chip + language switcher right.
- **Bottom Nav:** `64px + env(safe-area-inset-bottom)`, `--bg-surface`, max 4 items (`Bill`, `Items`, `Customers`, `More`; Cashier sees `Bill`, `Items`, `Customers`). Active item shows `--brand-50` / `--action-50` pill behind the 24px icon (Ref 2) + bold label below.
- **Tabs (Radix Tabs):** `48px` height, underline or pill active state.
- **Business Switcher (Radix Dialog / Sheet):** Bottom sheet listing all owner businesses + _"All businesses"_ option on Reports.

### 10. Overlays (Bottom Sheet, Modal Dialog, Approval Dialog, Toast, Banners)

- **Bottom Sheet (Radix Dialog styled as bottom sheet):** Default for pickers/forms on phone; `--radius-sheet` (24px) top corners, `--shadow-2`, drag handle, `16px` padding.
- **Modal Dialog (Radix AlertDialog / Dialog):** Reserved for destructive confirmations (void bill, unlink WhatsApp, delete customer data) and Manager PIN / OTP approval.
- **Toast / Snackbar:** Bottom-floating above nav (`z-60`), auto-dismiss 4s, supports _"Undo"_ button for non-financial actions.

### 11. Scanner UI

- Full-screen (`z-70`) dark overlay (`#09090B` at 92%), `240px × 240px` rounded viewfinder with 4 corner brackets, top bar with `Torch` toggle (`Flashlight` icon + `"Light"`) and `Close` (`X` + `"Close"`), continuous-mode count chip (`"Scanned: 3"`), bottom sticky manual barcode input + `"Add"` fallback. On scan success: tick icon + border flash + 40ms vibrate + beep. Permission denied shows a plain-language help card + manual entry button.

### 12. Billing Amount Summary Block

- Sticky bottom panel above the bottom nav: compact rows for `Subtotal`, `Discounts`, `Coins (-₹50)`, `Round off`, and a prominent divider above `TOTAL` (`--text-display-money`, right-aligned tabular). Immediately followed by the full-width 52px primary button (`Charge ₹750 →`).

### 13. UPI QR Payment Panel & Cash Keypad

- **UPI:** Centered `200px × 200px` QR code on white background, payee name + amount in `--text-display-money`, warning banner (`--warning-bg`): _"Check your own UPI app, then tap Payment received"_, and 52px `"Payment received"` primary button.
- **Cash:** Large `--text-body-lg` input (`₹` prefix), quick-note chips (`Exact`, `₹500`, `₹1000`, `₹2000`), live `"Change to return: ₹X"` in `--text-money`.

### 14. Receipt & Public Bill Page (`/b/:token`) & Thermal Print

- **On-screen Receipt Card:** Monospace-friendly clean summary with shop header, bill no, items, totals, coin activity, and QR.
- **Public Bill Page (`/b/:token`):** Flat `--action-primary` header band with shop name, white rounded card with bill total hero, item list, coin balance card (`--coin-bg`), and recent coin activity.
- **Thermal Print (58mm = 32 chars/line, 80mm = 48 chars/line):** Pure monochrome (`#000` on `#FFF`), ESC/POS text for ASCII/English; **canvas-rendered bitmap raster** for Hindi, Bengali, and Odia so printers lacking Indic ROM fonts print crisp text; centered 160px QR linking to `/b/:token` + receipt footer.

### 15. Charts & Report Widgets (Lazy-Loaded)

- Simple horizontal bar/sparkline widgets using `--action-primary` + `--bg-muted`, direct value labels in tabular numerals, zero 3D/gradient chart junk. Includes: `Today Sales Hero`, `Cash vs UPI Split Bar`, and `Top 5 Items` ranked list.

### 16. Skeleton Loaders, Error Boundary, Offline Page, Update Banner

- **Skeletons:** Static `--bg-muted` blocks (`--radius-card`); never shimmer under `prefers-reduced-motion`.
- **Error Boundary & Offline Page:** Plain-language recovery screen with `"Reload"` / `"Back to Bill"` 52px CTA.
- **Update Banner:** Calm top `--info-bg` bar: _"New version ready"_ + `"Update"` button (never force-reloads mid-bill).

---

## 8. Screen Patterns (360px Portrait)

### 8.1 Core 30-Second Billing Flow Wireframe (360px)

```
+------------------------------------------+
| [Uncle Shoes v]      [Synced] [EN v]     |  56px Top Bar
+------------------------------------------+
| [  (o) Scan barcode  ]  [Quick-sell][+]  |  Thumb-friendly top/scan
| +--------------------------------------+ |
| | Bata Comfit Sandal (7, Brown)        | |
| | MRP 700  ₹600       [-] 1 [+]  [Del] | |  Cart Line (min 64px)
| +--------------------------------------+ |
| | Customer: Ramesh (+91...3210)  12c   | |  Customer & Coin row
| | Redeem coins (max 12): [ 10 ] (-₹10) | |
| +--------------------------------------+ |
| Subtotal ₹600 · Coins -₹10               |  Sticky Summary Block
| TOTAL                              ₹590  |  (--text-display-money)
| [         Proceed to Payment →         ] |  52px Primary CTA
+------------------------------------------+
| [Bill*]   [Items]   [Customers]  [More]  |  64px + safe-area
+------------------------------------------+
```

### 8.2 Key Screen Recipes

- **Login:** Top bar with Language switcher → Heading + 1-line helper → Segmented tab (`Owner` | `Staff`) → Owner (`Username` + `Password` + `"Forgot password?"`) or Staff (`Shop code` + `Username` + `6-box PIN`) → 52px primary `"Sign in"` CTA.
- **Sign-up & Onboarding (4 steps):** Step indicator (`1 of 4`) → big heading + 1-line helper → fields → 52px `"Continue"` at bottom. Recovery codes screen locks `"Continue"` until checkbox _"I saved these 10 codes"_ is ticked.
- **Home / Reports Dashboard (Owner/Manager; hidden for Cashier):** Business switcher (includes `"All businesses"` for Owner) → Today's Sales Hero stat card → Cash vs UPI split bar → WhatsApp Gateway health card → Top 5 items → Low-stock alert card → Day close CTA.
- **Scanner:** Full-screen camera → centered 240px rounded bracket viewfinder → top `Light` + `Close` → bottom manual code input + `Add`.
- **Customer Picker / Detail:** Search by last 4+ digits → 64px rows with initials avatar, phone, coin badge, udhaar badge → Detail shows verified badge, consent chip, WhatsApp status history, coin/credit ledgers, and `Send reminder` / `Verify phone (OTP)`.
- **Discount / Approval & OTP Modal:** If discount > cashier limit or `< min_price`, opens Manager PIN modal. If `redeem_verification = whatsapp_otp`, opens 6-box OTP modal with 60s resend timer and instant _"Use Manager PIN instead"_ fallback (auto-triggers when offline).
- **Payment:** Segmented `Cash | UPI | Credit | Split` → panel (Cash change calculator / UPI QR + manual check notice / Credit customer check) → 52px `"Payment received"` CTA.
- **Done:** Success icon + Bill No + Total hero → 3 clear actions: `Print`, `WhatsApp` (auto-queued with status chip or manual `wa.me` fallback), and 52px `"New bill"` primary CTA.
- **Products List & Variant Form:** Search + `"Scan"` + `"Add item"` → Form prefills scanned barcode, supports `"Save & Add another size"` for rapid multi-variant entry. Cost/margin fields omitted for Cashiers.
- **Stock & Stock Count:** Filter (`All` / `Low` / `Negative`) → 64px variant rows with current stock badge and `+ Purchase` / `Adjust` sheet.
- **Returns, Labels, Staff, Settings, Printer, Diagnostics, Sync, Public Bill, Demo:** Single-column 560px max-width cards on `--bg-app`, 16px gutter, 48px+ targets, every destructive action guarded by confirmation dialog.

---

## 9. Multi-Script and i18n Rules

- **Line-height:** Latin `1.44`, Indic (`:lang(hi)`, `:lang(bn)`, `:lang(or)`) `1.56–1.60` so upper/lower vowel matras never clip.
- **Wrapping & Truncation:** Labels wrap up to 2 lines (`line-clamp-2`); never use `text-overflow: ellipsis` on form labels or buttons. Money (`₹1,23,456`) uses `whitespace-nowrap` and never truncates.
- **Bottom Nav on 360px:** 4 items = ~86px per tab; labels use `12px–13px` (`--text-label` / `--text-caption`), max 2 lines, short localized words agreed per language.
- **Buttons & Chips:** Min-width `48px`, horizontal padding `12px–16px`, `flex-wrap` allowed on chip groups.
- **Numerals & Direction:** Latin digits (`0–9`) default everywhere; optional native digits via `Intl.NumberFormat` setting. All 4 languages are LTR (no RTL needed).
- **30–40% Expansion Test Checklist (360px in `en`, `hi`, `bn`, `or`):** Login, Onboarding, Bill (cart + sticky total), Payment (UPI/Cash/Split), Done, Items List, Add Product/Variant, Customers List, Customer Detail, Reports Dashboard, Settings (+ WhatsApp), Public Bill `/b/:token`.

---

## 10. Accessibility Checklist

- [x] Every text/background pair ≥ **4.5:1** (AA); UI boundaries & focus rings ≥ **3.0:1** (verified numerically in §5.4).
- [x] Visible `2px` `--focus-ring` with `2px` offset on all interactive elements (`:focus-visible`).
- [x] Explicit `<label for="...">` above every input (never placeholder-only).
- [x] Minimum `48 × 48px` touch targets; primary CTAs `52px` tall.
- [x] Every icon-only utility button (`Close`, `Refresh`, `Remove`) has an i18n `aria-label`.
- [x] Inline errors linked via `aria-describedby` and announced with `role="alert"`.
- [x] Zero information conveyed by colour alone (always icon + text + sign).
- [x] Full `prefers-reduced-motion: reduce` support.
- [x] Layouts remain usable at 200% browser text zoom without overlapping controls.
- [x] Scanner & 6-box PIN/OTP entry support keyboard navigation and screen-reader announcements.

---

## 11. Implementation Handoff (For M14 — Do Not Apply Yet)

### 11.1 CSS Variables (`apps/web/src/styles/tokens.css`)

```css
:root {
  /* Fonts */
  --font-latin: 'Inter';
  --font-indic:
    'Anek Devanagari', 'Anek Bangla', 'Anek Odia', 'Noto Sans Devanagari', 'Noto Sans Bengali',
    'Noto Sans Oriya';
  --font-sans: var(--font-latin), var(--font-indic), system-ui, -apple-system, sans-serif;

  /* Direction A: Bazaar Teal (Default) */
  --bg-app: #f4f6f8;
  --bg-surface: #ffffff;
  --bg-surface-raised: #ffffff;
  --bg-muted: #e2e8f0;
  --border-subtle: #e2e8f0;
  --border-strong: #64748b;
  --text-primary: #0f172a;
  --text-secondary: #334155;
  --text-muted: #475569;
  --text-on-brand: #ffffff;
  --action-primary: #0f766e;
  --action-primary-hover: #115e59;
  --action-primary-pressed: #134e4a;
  --action-disabled: #cbd5e1;
  --focus-ring: #0f766e;
  --brand-soft: #f0fdfa;

  /* Semantic Status */
  --success-bg: #dcfce7;
  --success-text: #166534;
  --success-solid: #16a34a;
  --warning-bg: #fef3c7;
  --warning-text: #92400e;
  --warning-solid: #d97706;
  --danger-bg: #fee2e2;
  --danger-text: #b91c1c;
  --danger-solid: #dc2626;
  --info-bg: #dbeafe;
  --info-text: #1d4ed8;
  --info-solid: #2563eb;
  --coin-bg: #fef3c7;
  --coin-text: #92400e;
  --coin-solid: #d97706;
  --overlay-scrim: rgba(15, 23, 42, 0.45);

  /* Radii & Shadows */
  --radius-input: 14px;
  --radius-button: 14px;
  --radius-card: 16px;
  --radius-sheet: 24px;
  --shadow-1: 0 1px 2px rgba(15, 23, 42, 0.06);
  --shadow-2: 0 8px 24px rgba(15, 23, 42, 0.14);
}

[data-theme='ink-vermilion'] {
  --bg-app: #faf8f5;
  --bg-muted: #f0ece6;
  --border-subtle: #e4e4e7;
  --border-strong: #71717a;
  --text-primary: #18181b;
  --text-secondary: #3f3f46;
  --text-muted: #52525b;
  --action-primary: #c2410c;
  --action-primary-hover: #9a3412;
  --action-primary-pressed: #7c2d12;
  --action-disabled: #e4e4e7;
  --focus-ring: #c2410c;
  --brand-soft: #fff7ed;
}
```

### 11.2 Tailwind Mapping (`tailwind.config.ts`)

```ts
theme: {
  extend: {
    fontFamily: { sans: ['var(--font-sans)'] },
    colors: {
      app: 'var(--bg-app)',
      surface: 'var(--bg-surface)',
      muted: 'var(--bg-muted)',
      'border-subtle': 'var(--border-subtle)',
      'border-strong': 'var(--border-strong)',
      primary: 'var(--text-primary)',
      secondary: 'var(--text-secondary)',
      'text-muted': 'var(--text-muted)',
      action: {
        DEFAULT: 'var(--action-primary)',
        hover: 'var(--action-primary-hover)',
        pressed: 'var(--action-primary-pressed)',
        disabled: 'var(--action-disabled)',
      },
      success: { bg: 'var(--success-bg)', text: 'var(--success-text)', solid: 'var(--success-solid)' },
      warning: { bg: 'var(--warning-bg)', text: 'var(--warning-text)', solid: 'var(--warning-solid)' },
      danger: { bg: 'var(--danger-bg)', text: 'var(--danger-text)', solid: 'var(--danger-solid)' },
      info: { bg: 'var(--info-bg)', text: 'var(--info-text)', solid: 'var(--info-solid)' },
      coin: { bg: 'var(--coin-bg)', text: 'var(--coin-text)', solid: 'var(--coin-solid)' },
    },
    borderRadius: {
      input: 'var(--radius-input)',
      button: 'var(--radius-button)',
      card: 'var(--radius-card)',
      sheet: 'var(--radius-sheet)',
    },
  },
}
```

### 11.3 File Plan & Theme Switching

- `apps/web/src/styles/tokens.css` & `apps/web/src/styles/fonts.css`
- `apps/web/tailwind.config.ts`
- `apps/web/src/components/ui/`: `Button.tsx`, `Input.tsx`, `PinOtpInput.tsx`, `Stepper.tsx`, `StatusChip.tsx`, `Card.tsx`, `BottomSheet.tsx`, `Modal.tsx`, `Toast.tsx`, `Skeleton.tsx`.
- Dev-only `/design` route rendering a live component gallery with a `Direction A / Direction B` toggle (`document.documentElement.setAttribute('data-theme', ...)`).
- **M14 DoD:** Owner approves Direction A or B, all AA checks pass, `/design` gallery complete, zero functional/test regressions.

---

## 12. Open Questions for the Owner (`OWNER TO CONFIRM`)

1. **Final Visual Direction:** Confirm **Direction A ("Bazaar Teal", recommended)** vs **Direction B ("Ink and Vermilion")**.
2. **Paid Font Licence:** Confirm whether you want to use free **Inter + Anek** (zero licensing steps) or supply self-hosted WOFF2 files for a licensed Latin family (**Suisse Int'l** / **Graphik**) and confirm PWA/web-embedding licence + private repo delivery.
3. **Licensed Indic Family:** Confirm if you hold a paid Indic UI font or if **Anek Devanagari / Bangla / Odia** (with Noto fallback) is approved.
4. **Product Name & Logo:** Confirm keeping **Tillivo** and wordmark.
5. **Native-Script Reviewers & Printer Model:** Confirm reviewers for `hi`/`bn`/`or` and target 58mm/80mm thermal printer model.

---

## 13. Do and Don't Cheat Sheet

| DO                                                                         | DON'T                                                       |
| -------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Use flat solid colours from semantic tokens (`bg-surface`, `text-primary`) | Use gradients, glass blurs, neon glows, or decorative blobs |
| Make `₹` totals the hero (`tabular-nums lining-nums`)                      | Truncate money or use floating-point calculations           |
| Pin one 52px primary CTA in the thumb zone                                 | Put two primary-filled buttons on one screen                |
| Pair every important icon with a visible i18n label                        | Use icon-only navigation or rely on colour alone for status |
| Self-host subsetted WOFF2 fonts & precache offline                         | Load Google Fonts or any CDN script at runtime              |
| Keep `min-height: 48px` targets and `≥ 4.5:1` AA contrast                  | Ship tiny <13px grey text or placeholder-only inputs        |
