# Prolx V4 — Verification & Test Report

## 1. Read-Only Live Database Reconciliation Audit (Zero Writes, No PII)
Executed read-only SELECT audit against configured Supabase project before any edits:
- **Organizations**: 1 (`Prolx Limited`, slug `prolx`, timezone `Asia/Karachi`)
- **Career Jobs**: 6 total
  - 1 Open: `Sales And Marketing` (`f7d1bddd-5979-4c78-8681-f32e87966f98`, `Internship`, `Marketing`, `BIC Aust`)
  - 5 Closed: `Full Stack Developer` (`BIC Aust`), `Video Editor`, `Wordpress`, `Social Media Manager`, `Graphic Design` (`Hybird`)
- **Existing `recruitment_applications`**: 1 row (`stage = 'applied'`, **`job_id = NULL`**, **`portfolio_url = NULL`**)
- **Existing `contacts` with `Application · `**: 1 row (`Application · Sales And Marketing`, has phone, 0 embedded portfolio links, 0 duplicates, matches existing email in `recruitment_applications`, **1 exact single title match**, 0 ambiguous, 0 unmatched)
- **Storage Security Finding**: Legacy `career-applications` bucket currently has `public: true`. V4 migration creates private `recruitment-cvs` (`public: false`, 5 MB PDF limit) and sets `career-applications` to `public: false`.

## 2. Automated Verification Matrix

| Scenario | Layer | Status | Evidence |
|---|---|---|---|
| Apply to two separate openings with identical title | Local PostgreSQL (PGlite) | **PASS** | `tests/recruitment-v4-db.cjs` PASS 2 — distinct immutable `job_id`, isolated counts, same email allowed across different openings |
| Double tap, lost response & retry | Local PostgreSQL (PGlite) | **PASS** | `tests/recruitment-v4-db.cjs` PASS 3 — identical receipt returned (`replayed: true`), 1 application row, 2 queued comms (0 duplicates) |
| Close job while form is open | Local PostgreSQL (PGlite) | **PASS** | `tests/recruitment-v4-db.cjs` PASS 4 — `FOR UPDATE` row lock refuses closed role (`JOB_CLOSED`), existing history retained |
| Legacy unlinked ATS row + contact-only recovery | Local PostgreSQL (PGlite) | **PASS** | `tests/recruitment-v4-db.cjs` PASS 5 — audited match & import, contacts preserved, timestamps preserved, 2nd run = 0 duplicates (`noop`) |
| Stage transitions & interview conflict detection | Local PostgreSQL (PGlite) | **PASS** | `tests/recruitment-v4-db.cjs` PASS 6 — HR stage move + overlapping interviewer slot rejected with `SCHEDULE_CONFLICT` |
| Live scorecard, denominator lock & stale edit guard | Local PostgreSQL (PGlite) + Playwright | **PASS** | `tests/recruitment-v4-db.cjs` PASS 7 & `outputs/v4/recruitment-scorecard-1440.png` — 4/5 rating saved, stale version rejected (`STALE_VERSION`) |
| Multi-tenant (Org B -> Org A) & unassigned staff RBAC | Local PostgreSQL (PGlite) | **PASS** | `tests/recruitment-v4-db.cjs` PASS 8 — Org B, unrelated staff, and unassigned interviewer strictly denied (`42501`) |
| Rollback migration dry run | Local PostgreSQL (PGlite) | **PASS** | `tests/recruitment-v4-db.cjs` PASS 9 — `docs/v4-recruitment-rollback.sql` cleanly reverts V4 objects while keeping all applications & contacts |
| Phone normalization (`03XXXXXXXXX` -> `+923XXXXXXXXX`), WhatsApp URL, PDF magic bytes, URL scheme | Unit Test | **PASS** | `tests/recruitment-v4-unit.cjs` — ALL assertions passed |
| Prolx V3 Attendance & Shift Recovery Regression | Local PostgreSQL (PGlite) | **PASS** | `tests/shift-integration.cjs` — all geofence, overnight recovery, lunch break, correction, and rollback checks passed |
| TypeScript & Next.js Production Build | Compiler / Bundler | **PASS** | `npx tsc --noEmit` (0 errors) & `npm run build` (33/33 pages built cleanly) |
| Public website (3D ring, no hero mockup, trust row, `/corporate#certificate`, uniform `/team`, `/testimonials`, `/careers/[id]`) | Live Chrome Playwright | **PASS** | `tests/v4-browser-verify.cjs` — verified across 320, 360, 390, 430, 768, 1024, 1440px, short desktop (1280×620), and reduced motion |
| Live email delivery via Resend to real inboxes | External Provider | **BLOCKED (By Policy)** | Intentionally simulated via `PROLX_EMAIL_DRY_RUN=1`; real emails were NOT sent per safety rules |
| Production DB migration & remote deployment | Production | **UNTESTED / UNCHANGED (By Policy)** | Production database and deployment left untouched pending owner approval |
