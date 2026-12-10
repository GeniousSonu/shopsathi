# Tillivo

Offline-first PWA for small Indian shops: barcode billing, inventory, cross-shop loyalty coins, Bluetooth ESC/POS printing, and WhatsApp bills.

## Monorepo Layout

- `apps/web` — React 18 + Vite + TypeScript strict PWA (`@tillivo/web`)
- `packages/shared` — Pure money (integer paise), loyalty coin, permission, and billing domain logic (`@tillivo/shared`)
- `supabase/migrations` — Postgres schema + Row-Level Security (RLS) + `get_public_bill` RPC
- `supabase/functions` — Edge Functions (`owner-signup`, `staff-create`, `staff-login`, `recovery-codes`, `seed-demo`)
- `infra/keepalive-worker` — Cloudflare Worker daily cron: keeps the Supabase free tier awake and runs the product-photo cleanup (`pnpm test:keepalive`)

## Quick Start

```bash
pnpm install
cp .env.example apps/web/.env.local
pnpm dev
```

## Scripts

- `pnpm dev` — Start Vite dev server
- `pnpm build` — Typecheck and build production PWA (`apps/web/dist`)
- `pnpm test` — Run all Vitest unit tests (`@tillivo/shared` + `@tillivo/web`)
- `pnpm test:rls` — Run Postgres RLS tests (`supabase/tests/rls.mjs`)
- `pnpm test:e2e` — Run Playwright E2E suite
- `pnpm check:i18n` — Verify 100% key coverage across `en`, `hi`, `bn`, `or`
- `pnpm lint` / `pnpm typecheck` / `pnpm format:check` — Code quality checks
