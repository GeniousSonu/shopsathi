# ShopSathi

Offline-first PWA for small Indian shops: barcode billing, inventory, cross-shop loyalty coins, Bluetooth ESC/POS printing, and WhatsApp bills.

## Architecture & Docs

- [PRD.md](PRD.md) — Product requirements & milestones (M0–M15)
- [ARCHITECTURE.md](ARCHITECTURE.md) — Offline-first Dexie + Outbox sync + Supabase RLS architecture
- [DESIGN.md](DESIGN.md) — CSS-variable design tokens and layout rules
- [docs/MANUAL_STEPS.md](docs/MANUAL_STEPS.md) — Human setup steps (Supabase, Cloudflare, real printer & phone)
- [docs/FINAL_REPORT.md](docs/FINAL_REPORT.md) — Verification results & release summary

## Monorepo Layout

- `apps/web` — React 18 + Vite + TypeScript strict PWA (`@shopsathi/web`)
- `packages/shared` — Pure money (integer paise), loyalty coin, permission, and billing domain logic (`@shopsathi/shared`)
- `supabase/migrations` — Postgres schema + Row-Level Security (RLS) + `get_public_bill` RPC
- `supabase/functions` — Edge Functions (`owner-signup`, `staff-create`, `staff-login`, `recovery-codes`, `seed-demo`)
- `infra/keepalive-worker` — Cloudflare Worker cron to keep Supabase free tier awake

## Quick Start

```bash
pnpm install
cp .env.example apps/web/.env.local
pnpm dev
```

## Scripts

- `pnpm dev` — Start Vite dev server
- `pnpm build` — Typecheck and build production PWA (`apps/web/dist`)
- `pnpm test` — Run all Vitest unit tests (`@shopsathi/shared` + `@shopsathi/web`)
- `pnpm test:rls` — Run Postgres RLS tests (`supabase/tests/rls.mjs`)
- `pnpm test:e2e` — Run Playwright E2E suite
- `pnpm check:i18n` — Verify 100% key coverage across `en`, `hi`, `bn`, `or`
- `pnpm lint` / `pnpm typecheck` / `pnpm format:check` — Code quality checks
