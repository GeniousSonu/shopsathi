# QA State (Resume Checkpoint)

- **Current Phase:** Phase 6-7 Complete
- **Last Completed Test ID:** T-028 (All T-001..T-028 PASS)
- **Open Bugs:** 0 (6 fixed, 1 n/a by design)
- **Environment:**
  - Local Postgres 16 (Docker container on `postgres://postgres:postgres@localhost:54329/tillivo_test`) with all migrations applied
  - Production build served locally (`vite preview --port 4173`) + Supabase mocks
  - Playwright Chromium (`360x800` primary, `1280x800` desktop, `640x360` landscape, `4x` CPU throttle)
