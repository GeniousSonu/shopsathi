# ShopSathi WhatsApp Gateway (`apps/wa-gateway`)

Outbound-only Node.js 20+ (ESM) service that connects to Supabase and WhatsApp via `@whiskeysockets/baileys@7.1.1`.

> **Important:** Uses an unofficial reverse-engineered WhatsApp Web client. Never describe this to end users as official WhatsApp. Always use a separate shop SIM/number.

## Free Always-On Hosting Options

| Option                                           | Pros                                                            | Cons                                                                     |
| ------------------------------------------------ | --------------------------------------------------------------- | ------------------------------------------------------------------------ |
| **Oracle Cloud Always Free (ARM Ampere A1)**     | 24/7 uptime, 1–4 OCPUs & 6–24 GB RAM free forever, Docker-ready | Requires card verification at sign-up (not charged on Always Free)       |
| **Spare PC / Laptop / Raspberry Pi at the shop** | Zero cloud setup, runs on shop power/Wi-Fi                      | Stops if power/internet drops (PWA falls back to manual `wa.me`)         |
| **Old Android phone with Termux + `node`**       | Uses hardware you already own                                   | Android battery optimization can kill background processes unless pinned |

## Quick Start

1. Copy `.env.example` to `.env` and fill `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `WA_AUTH_ENC_KEY` (`openssl rand -base64 32`), and `OTP_HMAC_SECRET` (`openssl rand -hex 32`).
2. Build and run:
   ```bash
   pnpm --filter @shopsathi/wa-gateway build
   pnpm --filter @shopsathi/wa-gateway start
   ```
   Or with Docker Compose:
   ```bash
   cd apps/wa-gateway && docker compose up -d
   ```
3. No inbound ports are required. Optional local-only health check: set `HEALTH_PORT=8787` (binds strictly to `127.0.0.1`).
