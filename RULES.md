# RULES: Mandatory Working Rules

Every agent MUST follow these rules in every session. If a rule blocks the task, stop and ask the product owner. Do not work around a rule.

---

## 1. Before you start

1. Read `MEMORY.md`, then `TASKS.md`, then the relevant parts of `PRD.md` and `ARCHITECTURE.md`.
2. Work on exactly one task at a time, in the order listed in `TASKS.md`.
3. If a requirement is unclear or conflicts with another, ask. Do not guess about money, coins, permissions, deleting data, or security.
4. Do not add features, libraries or services that are not in the PRD without approval.

## 2. Scope

- **Brand rule:** The product name is **Tillivo**. Use the `BRAND` constant (`@tillivo/shared`) and i18n `{{brand}}` interpolation. Never hardcode the name. Never reintroduce any retired name.
- MUST NOT build anything in PRD Section 2 "Non-goals".
- MUST NOT add paid services, SMS, payment gateways or custom-domain dependencies. Email is limited to M17 transactional account email (verification/reset codes, new sign-in alerts) through `supabase/functions/_shared/email.ts`; never send customer data, receipts or marketing by email.
- MUST NOT start visual polish before milestone M14. Use `DESIGN.md` tokens and plain components until then.
- Small refactors needed for the current task are fine. Large unrelated refactors are not.

## 3. Code standards

- TypeScript strict. No `any` without a comment explaining why. No `@ts-ignore`.
- Small files and functions. One responsibility each. Name things plainly.
- Feature folders: `features/<name>/` with components, hooks and tests together.
- UI code MUST NOT contain business logic. Money, discounts, coins and permissions live in `packages/shared` as pure, tested functions.
- UI MUST NOT call Supabase or Dexie directly. Use repositories.
- Validate all external input with zod (forms, scanned codes, sync payloads).
- No dead code, no commented-out code, no `console.log` in committed code.
- Handle loading, empty, error and offline states for every screen.

## 4. Money and data

- Money is integer paise. Never floats. Never `toFixed` for calculations.
- Never edit or delete bills, bill items, payments, stock movements, coin or credit ledger rows. Correct with reversing entries.
- Stock and coin balances are computed from ledgers.
- Every bill save is one atomic local transaction.
- Every table has RLS. Every migration is in `supabase/migrations` and is reversible or clearly documented.
- Snapshot names and prices on bill items.
- IDs are client-generated UUIDs; sync operations must be idempotent.

## 5. Security and privacy

- No secrets in the repo, client code, logs or screenshots. Service keys only in Edge Function secrets.
- Permissions are enforced in RLS and in the UI. UI hiding alone is never enough.
- Cashiers MUST NOT receive cost price or profit data, even in network responses or local cache.
- Analytics, Sentry and logs MUST NOT contain phone numbers, names, bill amounts or item names.
- **WhatsApp gateway rules:**
  - Install and use ONLY the official `@whiskeysockets/baileys` package (pinned exact version). No forks or `@adiwajshing/baileys`.
  - Never log OTP codes, auth keys, full phone numbers, or message bodies. Mask phones as `+91XXXXXX1234`.
  - Never bypass `WhatsAppTransport`, rate limits, warm-up caps, consent checks, opt-out checks, or the circuit breaker.
  - Never expose a public inbound port on `apps/wa-gateway`.
  - Never block a sale because WhatsApp or OTP is unavailable; always degrade to `wa.me` / manager PIN.
- Customer phone capture requires the consent line (PRD 8.6).
- Use only MIT, Apache-2.0, BSD or ISC dependencies. Ask before adding anything else.
- Keep dependencies few. Prefer small, maintained libraries. Record each new dependency and its license in `docs/decisions.md`.

## 6. Offline and sync

- The UI MUST work with no network for billing, scanning, stock and reports.
- Never block a sale on a network call.
- Never reject or drop an already-completed offline sale during sync. Flag and report instead.
- Sync failures are visible to the owner, never silent.
- Never force-reload the app during use. Updates are applied after the user confirms.

## 7. Internationalization

- No hardcoded user-facing text. Use i18n keys for everything, including errors, empty states, receipts and WhatsApp text.
- Every key exists in `en`, `hi`, `bn`, `or`. CI fails on missing keys.
- Mark AI-drafted non-English text "needs native review" in `docs/decisions.md`.
- Test long strings on a 360px-wide screen.
- Fonts are self-hosted. No runtime third-party CDN requests.

## 8. UI rules (until M14)

- Use design tokens from `DESIGN.md`. No hardcoded colors, sizes or fonts.
- Minimum touch target 48px. One primary action per screen.
- Keep screens plain and readable. No decorative elements.
- Every destructive action needs confirmation or undo.

## 9. Testing

- New domain logic: unit tests first or alongside. Coins, money and permissions need exhaustive cases.
- New table or policy: RLS test for each role.
- New user flow: Playwright test for the happy path and one failure path.
- Test offline: airplane-mode scenario for every feature that touches data.
- Do not mark a task done with failing, skipped or deleted tests.
- Test on a real low-end Android phone at least at M3, M5, M6 and M15.

## 10. Git and delivery

- Branch per task: `feat/<milestone>-<short-name>`. Small commits with clear messages (`feat:`, `fix:`, `chore:`, `test:`, `docs:`).
- Open a preview deployment for every milestone. Include in the report: what changed, how to test, screenshots on 360px width, known gaps.
- Do not merge to main until the milestone's Definition of Done in `TASKS.md` is met and the owner approves.
- Never force-push to main. Never rewrite shared history.

## 11. Definition of Done (every task)

- [ ] Behavior matches the PRD acceptance criteria
- [ ] Types, lint and unit tests pass
- [ ] Works offline (if data-related)
- [ ] All four languages complete for new text
- [ ] No permission leaks (RLS test passes)
- [ ] No personal data in logs or analytics
- [ ] Loading, empty, error states handled
- [ ] `TASKS.md` and `MEMORY.md` updated
- [ ] Preview deployed and checked on a phone-sized screen

## 12. Communication

- When blocked or unsure, ask a short, specific question with 2-3 options and your recommendation.
- Report plainly: done, not done, risks. No filler, no hype.
- Record important decisions in `docs/decisions.md` with date and reason.
- If you discover a PRD mistake, report it. Do not silently work around it.

## 13. Absolute prohibitions

1. Floating-point money.
2. Deleting or editing financial records.
3. Secrets in client code or repo.
4. Skipping RLS.
5. Hardcoded text, colors or fonts.
6. Network-dependent billing.
7. Personal data in analytics or error reports.
8. Unapproved paid services or restrictive-license dependencies.
9. Marking work complete without running tests.
10. Guessing on open questions.

## 12. Schema & Sync Integrity Rules

- Every synced Dexie field MUST exist in `packages/shared/src/database.types.ts` / `SERVER_TABLE_COLUMNS` or be explicitly listed in `LOCAL_ONLY_FIELDS` (`pnpm audit:schema` enforces this in CI).
- Every new synced table MUST have matrix coverage in `supabase/tests/rls-matrix.mjs` and a round-trip entry in `supabase/tests/sync-contract.mjs`.
- Environment/schema errors (`42703`, `42P01`, `401`, `5xx`, timeouts) and owner/manager RLS rejections MUST NEVER be quarantined; keep them `pending` with backoff and raise a `sync_schema_error` alert.

## 13. Product Photo Rules

- All product photos MUST be re-encoded client-side in the Web Worker (stripping EXIF/GPS); never upload original files.
- Never add Cloudinary or another third-party image service without explicit owner approval; use `ImageStore` (`SupabaseImageStore` in v1).
- Storage writes happen ONLY through Edge-Function-issued signed upload URLs (`image_upload_url` + `image_confirm`); never add client write or list policies to `storage.objects`.
- Receipts and WhatsApp bills MUST NOT include product photos.
