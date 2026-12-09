# QA Coverage Matrix

Every PRD 8.x section, added feature, and router path is mapped to at least one Test Matrix ID.

| Requirement / Route                                             | Mapped Test IDs            | Status |
| --------------------------------------------------------------- | -------------------------- | ------ |
| PRD 8.1 Accounts & login (`/`, `/login`, `/signup`)             | T-001, T-002, T-003, T-004 | Mapped |
| PRD 8.2 Onboarding (`/onboarding`)                              | T-005                      | Mapped |
| PRD 8.3 Products, variants, categories (`/items`, `/items/new`) | T-010, T-012, T-013        | Mapped |
| PRD 8.4 Barcode scanner (`/items`, `/bill`)                     | T-011                      | Mapped |
| PRD 8.5 Billing POS (`/bill`)                                   | T-015, T-026               | Mapped |
| PRD 8.6 Customers (`/customers`, `/customers/:id`)              | T-018, T-019               | Mapped |
| PRD 8.7 Payments (`/bill`)                                      | T-016                      | Mapped |
| PRD 8.8 Receipt, printing, WhatsApp (`/b/:token`)               | T-017, T-020               | Mapped |
| PRD 8.9 Coins loyalty (`/customers`, `/bill`)                   | T-018                      | Mapped |
| PRD 8.10 Inventory & stock (`/stock`)                           | T-014                      | Mapped |
| PRD 8.11 Returns, exchanges, voids (`/returns`)                 | T-019                      | Mapped |
| PRD 8.12 Labels (`/labels`)                                     | T-019                      | Mapped |
| PRD 8.13 Udhaar credit (`/customers/:id`)                       | T-019                      | Mapped |
| PRD 8.14 Reports & dashboard (`/reports`)                       | T-021                      | Mapped |
| PRD 8.15 Staff & permissions (`/staff`)                         | T-004, T-009               | Mapped |
| PRD 8.16 Multi-business (`/businesses`)                         | T-008                      | Mapped |
| PRD 8.17 Settings (`/settings`, `/more`)                        | T-022, T-024               | Mapped |
| PRD 8.18 Backup & export (`/reports`, `/settings`)              | T-006, T-021               | Mapped |
| PRD 8.19 Demo mode removed                                      | T-025                      | Mapped |
| PRD 8.20 WhatsApp automation & OTP                              | T-020                      | Mapped |
| Access / Subscription & Platform Admin (`/platform`)            | T-006, T-007               | Mapped |
| Silent Sync & Data Status (`/sync`, `/diagnostics`)             | T-022, T-023               | Mapped |
| Product Photos & Label Reader                                   | T-012, T-013               | Mapped |
| Offline Fallback (`/offline`)                                   | T-024                      | Mapped |
| Security, RLS, XSS, Secrets                                     | T-026, T-027               | Mapped |
| i18n (4 langs), A11y (`axe-core`), Performance                  | T-001, T-028               | Mapped |
