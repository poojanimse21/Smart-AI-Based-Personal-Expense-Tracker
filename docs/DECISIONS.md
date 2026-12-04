# Architecture Decision Log

## DEC-001
- **Decision:** Keep Node.js + TypeScript + Express + built-in `node:sqlite` (`DatabaseSync`) instead of rewriting to Python Flask + MySQL.
- **Why:** The PRD explicitly notes Python/Flask/MySQL as a proposed constraint open to engineering review, while the existing AI Studio codebase, `package.json`, Vite dev middleware, `server/db.ts`, and `server/aiEngine.ts` are built in TypeScript/Node 24 with zero external DB setup required.
- **Alternatives considered:** Rewriting the backend in Python Flask + MySQL.
- **Impact:** Preserves full compatibility with `npm run dev`, Vite middleware mode, and zero-config local/container deployment while organizing `server/` into a clean modular monolith.
- **Date:** 2026-12-04

## DEC-002
- **Decision:** Preserve `/api/*` endpoint paths and in-memory `Authorization: Bearer <token>` authentication (plus `error` field in error payloads) instead of migrating to `/api/v1/*` or `HttpOnly` cookies.
- **Why:** The existing React frontend (`src/lib/api.ts` and all views in `src/views/`) sends `Bearer` tokens from memory and parses `errBody.error` on `/api/*`.
- **Alternatives considered:** Adding `/api/v1/*` routes and cookie/CSRF auth requiring frontend rewrites.
- **Impact:** 100% frontend compatibility without modifying working UI components.
- **Date:** 2026-12-04

## DEC-003
- **Decision:** Store monetary values in integer `paise` (`amount_paise = Math.round(amount * 100)`) and convert at API boundaries.
- **Why:** Satisfies PRD §14 fixed-precision money requirement without IEEE-754 floating-point drift in SQLite.
- **Alternatives considered:** Floating-point `REAL` or string-encoded decimals in SQLite.
- **Impact:** Exact arithmetic across dashboard totals, budgets, forecasts, and reports.
- **Date:** 2026-12-04

## DEC-004
- **Decision:** Enforce Ring-2 multi-tenant isolation via `TenantScopedRepository` requiring explicit `userId` on all tenant queries, and inject dynamic IST current date (`Asia/Kolkata`) instead of a hardcoded `'2026-12-03'` literal.
- **Why:** Prevents accidental unscoped SQL queries across tenants and ensures `scheduled` vs `posted` transaction statuses remain accurate as real calendar dates advance.
- **Alternatives considered:** Raw ad-hoc `db.prepare()` calls inside route handlers; keeping hardcoded `'2026-12-03'`.
- **Impact:** Centralizes tenant isolation and eliminates silent date drift.
- **Date:** 2026-12-04

## DEC-005
- **Decision:** Use Node's built-in `node:test` runner (`tsx --test`) for unit and API integration tests rather than adding Jest/Vitest dependencies.
- **Why:** Zero dependency bloat, fast execution, and native TypeScript support via `tsx`.
- **Alternatives considered:** Installing Vitest + Supertest.
- **Impact:** Reproducible automated testing with existing toolchain.
- **Date:** 2026-12-04
