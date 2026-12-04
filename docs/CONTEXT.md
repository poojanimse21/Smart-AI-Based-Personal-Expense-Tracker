# Project Context — RupeeLedger AI

- **Project name:** RupeeLedger AI (Smart AI-Based Personal Expense Tracker)
- **Project purpose:** Individual-focused personal finance web application for India (`INR`, `Asia/Kolkata` IST) combining a verified income/expense ledger, monthly & category budgeting, local AI/rule-based transaction categorization, data-sufficiency-gated expense forecasting, explainable saving recommendations, reporting/exports, and least-privilege admin operations.
- **Target users:** Individual Indian consumers (students, salaried employees, working professionals, freelancers, beginners) and internal platform operators (`admin` role).
- **Core modules:**
  1. Identity, Sessions & Privacy (`auth`, `profile`, `privacy` export/delete)
  2. Verified Ledger & Recurring Templates (`transactions`, `categories`, `recurring_templates`)
  3. Budgets & Deduplicated Alerts (`budgets`, `budget_category_limits`, `notifications`)
  4. Local AI Engine (`aiEngine` — categorization, forecasting, anomaly/saving recommendations)
  5. Dashboard & Reports (`dashboard`, `reports`, CSV export)
  6. Platform Admin Ops (`admin` status/bootstrap/login/overview, tenant governance, categories, model registry, audit logs)
- **Technology stack:**
  - Frontend: React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide icons (`src/`)
  - Backend: Node.js v24 (`node:sqlite` `DatabaseSync`, `node:crypto`), Express 4, TypeScript (`tsx`)
- **Backend architecture:** Modular monolith under `server/` + `server.ts` entrypoint with layered separation (`routes` → `controllers` → `services` → `repositories` → `db`), strict `TenantContext` (`userId`) repository scoping, and an isolated in-process local AI engine (`server/aiEngine.ts`).
- **Database:** Embedded SQLite (`rupeeledger.db`, WAL mode, `PRAGMA foreign_keys = ON`) with integer paise (`amount_paise`) for exact INR fixed-precision arithmetic.
- **Authentication strategy:** Per-user salted `scrypt` password hashes + 256-bit opaque bearer session tokens stored hashed (`SHA-256`) in `sessions` with 7-day expiry; strict role separation (`user` vs `admin`).
- **Authorization strategy:** Server-side RBAC (`requireAuth('user' | 'admin')`) + Ring-2 tenant-scoped repository queries (`WHERE user_id = ?`).
- **Important integrations:** Local in-process AI/ML rules + naive Bayes/history matcher (zero external AI API calls with raw ledger data per PRD §16). Optional `ADMIN_PASSCODE` env var or first-run admin bootstrap.
- **Current implementation status:** Prototype monolithic `server.ts` + `server/db.ts` + `server/aiEngine.ts` running with full React UI; refactoring into production-oriented modular architecture with centralized validation, error handling, security headers, repository guards, and automated tests.
- **Current development phase:** Phase 1–4 MVP + fast-follow implementation hardening (PRD v1.0).
- **Important constraints:**
  - INR only, `Asia/Kolkata` (IST) month boundaries.
  - Zero cross-tenant exposure; admin overview redacts raw transaction descriptions.
  - Preserve existing `/api/*` endpoints and JSON shapes expected by `src/` frontend.
  - No external bank/UPI aggregation, OCR, or paid subscriptions in MVP (PRD non-goals).
