# ShopSathi — Decisions Log

## 2026-12-07 — M0 Foundation

- **Monorepo:** `pnpm` workspace with `/apps/web` and `/packages/shared`, plus `/supabase/migrations`, `/supabase/functions`, and `/docs` per PRD 6.5.
- **TypeScript:** Strict mode (`strict: true`, `noUncheckedIndexedAccess: true`, `noImplicitOverride: true`). No `any` without explanatory comment.
- **Money & Coins:** All money represented as integer paise (`₹1 = 100 paise`). All money, rounding, and coin calculations live exclusively in `/packages/shared` as pure functions.
- **UI & Design Tokens:** Tailwind CSS v4 (or v3 with CSS variables) wired to semantic CSS custom properties (`--color-*`, `--space-*`, `--radius-*`, `--font-*`) from day one so M14 visual polish can restyle without touching components.
- **i18n:** `i18next` + `react-i18next` with `en`, `hi`, `bn`, `or` JSON files in `/apps/web/src/locales/{lang}.json`. AI-drafted `hi`, `bn`, `or` translations are marked `needs native review` until approved by native speakers (PRD 12).
- **Offline / PWA:** `vite-plugin-pwa` with Workbox `generateSW` strategy precaching app shell, locale files, and offline fallback route `/offline`.
- **Hosting / CI:** GitHub Actions workflow for lint, typecheck, unit tests, Playwright E2E, i18n key coverage check, and Cloudflare Pages deploy.
