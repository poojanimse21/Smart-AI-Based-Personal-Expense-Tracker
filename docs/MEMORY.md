# PROJECT MEMORY

## Current State
- **Backend status:** ✅ Complete, modular, production-verified. All 15 tests pass (`npm test`), TypeScript compiles (`npm run lint`), frontend builds (`npm run build`), and live server responds to all major endpoints (auth, dashboard, AI, RBAC, validation).
- **Current module:** All MVP and fast-follow backend modules implemented and verified (`auth`, `profile`, `privacy`, `transactions`, `categories`, `recurring`, `budgets`, `dashboard`, `ai/insights`, `notifications`, `reports`, `admin`).
- **Current implementation phase:** ✅ Production-ready backend complete (PRD v1.0 Phases 1–4). Zero pending backend tasks.

## Completed
- `/docs` AI context suite (14 specification files + `MEMORY.md`).
- Config & utilities (`server/config/env.ts`, `server/utils/errors.ts`, `server/utils/dateIst.ts`, `server/utils/logger.ts`).
- Security headers, `ALLOWED_ORIGINS` CORS policy, rolling p95 latency tracker, rate limiter, bearer session/RBAC auth (`server/middleware/`).
- Input validators (`server/validators/index.ts`).
- Ring-2 tenant-scoped repositories (`server/repositories/`).
- Domain services (`server/services/`) + local AI engine (`server/aiEngine.ts`).
- Thin controllers & Express routers (`server/controllers/`, `server/routes/`, `server/app.ts`, `server.ts`).
- Unit & API integration tests (`tests/unit/validators.test.ts`, `tests/unit/aiEngine.test.ts`, `tests/integration/api.test.ts`).

## In Progress
- None. All backend requirements from PRD v1.0 fully implemented and verified.

## Important Decisions
- Keep Node.js/TypeScript/Express + `node:sqlite` (`DatabaseSync`) instead of Flask/MySQL (`DEC-001`).
- Preserve `/api/*` paths, `Authorization: Bearer` tokens, and `{ error }` in error JSON for `src/lib/api.ts` compatibility (`DEC-002`).
- Store money as integer `paise` (`amount_paise`) and validate real calendar `date_ist` against dynamic `Asia/Kolkata` current date (`DEC-003`, `DEC-004`).
- Use `tsx --test` with `:memory:` SQLite for zero-bloat testing (`DEC-005`).

## Important Constraints
- INR currency & `Asia/Kolkata` (IST) boundaries only.
- Zero cross-tenant exposure; all tenant repository methods require `userId` (`TenantContext`), and foreign object IDs return uniform `404`.
- Admin overview never exposes raw transaction descriptions; raw financial descriptions never sent to external AI APIs.

## Known Issues
- `[!]` Transactional email delivery for password resets awaits approved SMTP provider (PRD OQ-10).
- `[!]` Bank/UPI aggregation & paid billing deferred to Phase 5 (PRD OQ-01, OQ-02, OQ-06).

## Next Actions
- Connect approved transactional email provider when PRD OQ-10 is resolved (password reset email delivery).
- Extend to bank/UPI aggregation & billing gateway when Phase 5 requirements are defined (PRD OQ-01, OQ-02, OQ-06).

## Important Files
- [server.ts](file:///c:/Users/Student/Downloads/zip/server.ts) — Entrypoint (schema init, seed, HTTP listen)
- [server/app.ts](file:///c:/Users/Student/Downloads/zip/server/app.ts) — Express assembly & Vite/static SPA serving
- [server/db.ts](file:///c:/Users/Student/Downloads/zip/server/db.ts) — SQLite connection, schema, scrypt/SHA-256 helpers, seed, audit log
- [server/aiEngine.ts](file:///c:/Users/Student/Downloads/zip/server/aiEngine.ts) — Local AI classifier, gated forecaster, recommendation engine
- [docs/API_CONTRACT.md](file:///c:/Users/Student/Downloads/zip/docs/API_CONTRACT.md) — Endpoint specifications
- [docs/BUSINESS_RULES.md](file:///c:/Users/Student/Downloads/zip/docs/BUSINESS_RULES.md) — Enforced business logic
