# ShopSathi — Milestone Progress

## M0 — Foundation

Status: Complete (local verification green; Cloudflare Pages preview deploys on push to GitHub with `CLOUDFLARE_API_TOKEN` & `CLOUDFLARE_ACCOUNT_ID`)

- [x] Initialize git repository and monorepo folder layout (`/apps/web`, `/packages/shared`, `/supabase/migrations`, `/supabase/functions`, `/docs`)
- [x] Workspace root config (`package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, ESLint, Prettier)
- [x] `/packages/shared`: money, rounding, Indian phone normalization, and loyalty coin pure functions + 12 unit tests
- [x] `/apps/web`: React 18 + Vite + TS strict + Tailwind CSS with CSS-variable design tokens + React Router + `vite-plugin-pwa` + `i18next` (`en`, `hi`, `bn`, `or`) + Dexie + Supabase client
- [x] Language switcher + offline page + PWA manifest/icons
- [x] Vitest + Playwright + i18n key coverage check (`pnpm check:i18n`) + CI workflow (`.github/workflows/ci.yml`) + Cloudflare Pages `_redirects`
