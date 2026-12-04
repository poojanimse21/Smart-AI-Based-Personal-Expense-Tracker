# Backend Engineering TODO

- [x] Inspect PRD v1.0, System Architecture Blueprint, frontend views, and existing backend
- [x] Create `/docs` AI context system (14 files + `MEMORY.md`)
- [x] Implement config, errors, security/CORS middleware, rolling metrics, and validators (`server/config/`, `server/utils/`, `server/middleware/`, `server/validators/`)
- [x] Implement Ring-2 tenant-scoped repositories (`server/repositories/`)
- [x] Implement domain services (`server/services/`)
- [x] Implement thin controllers and routes (`server/controllers/`, `server/routes/`, `server/app.ts`, `server.ts`)
- [x] Write automated unit and integration tests (`tests/`)
- [x] Run typecheck, tests, and production build verification
- [!] Email delivery integration for password reset links — waiting for approved SMTP/email provider (PRD OQ-10)
- [!] Bank/UPI account aggregation & billing gateway — deferred to Phase 5 (PRD OQ-01, OQ-02, OQ-06)
