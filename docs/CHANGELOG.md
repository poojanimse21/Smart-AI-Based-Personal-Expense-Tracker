# Changelog

## [2026-12-04]
- **Added:** `/docs` AI context & engineering documentation suite (`CONTEXT.md`, `REQUIREMENTS.md`, `ARCHITECTURE.md`, `API_CONTRACT.md`, `DATABASE.md`, `DECISIONS.md`, `BUSINESS_RULES.md`, `SECURITY.md`, `ERROR_HANDLING.md`, `VALIDATION.md`, `TESTING.md`, `DEPLOYMENT.md`, `CHANGELOG.md`, `TODO.md`, `MEMORY.md`).
- **Changed:** Refactoring monolithic `server.ts` into modular layered backend (`server/config`, `server/middleware`, `server/validators`, `server/repositories`, `server/services`, `server/controllers`, `server/routes`, `server/app.ts`) while preserving all `/api/*` frontend contracts.
- **Fixed:** Replaced hardcoded `'2026-12-03'` IST date checks with dynamic `Asia/Kolkata` current date; replaced hardcoded `apiP95Ms` metric with rolling request latency calculation; added `ALLOWED_ORIGINS` CORS handling, strict calendar date validation, security headers, centralized error handling, and `daily` report granularity support.
- **Added:** Unit and integration test suite under `tests/` (`npm test`, 15 tests across 3 suites).
