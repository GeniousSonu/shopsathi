# ShopSathi — Decisions Log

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
