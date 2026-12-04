# System Architecture

Derived from `public/assets/aistudio/Smart_AI-Based_Personal_Expense_Tracker___System_Architecture_358d85ed.pdf` and adapted to the running Node.js/Express/SQLite workspace.

## Layered Request Flow

```text
React SPA (src/)
   ↓ HTTPS / REST JSON + Bearer Token
Express Security & Middleware Layer (headers, JSON body limit, request logger, rate limiter)
   ↓
Routes (server/routes/*) — HTTP mapping & Auth/RBAC middleware
   ↓
Controllers (server/controllers/*) — Request parsing, validation, HTTP status & JSON response
   ↓
Services (server/services/*) — Business rules, transactions, orchestration, local AI engine
   ↓
Repositories (server/repositories/*) — Tenant-scoped SQL queries (Ring 2 TenantContext guard)
   ↓
SQLite Database (server/db.ts — rupeeledger.db in WAL mode with FK enforcement)
```

## Architectural Planes & Components

1. **Client Layer:** Consumer Web App (`DashboardView`, `TransactionsView`, `BudgetsView`, `AIInsightsView`, `ReportsView`, `ProfilePrivacyView`, `AuthView`) and isolated Platform Admin Portal (`AdminPortalView`) with zero shared navigation.
2. **Edge & Middleware Layer:**
   - Security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `X-XSS-Protection`, `X-Powered-By` disabled).
   - Sliding-window rate limiter on auth/admin-login/bootstrap endpoints.
   - `requireAuth(requiredRole?)` resolves `Bearer` token → SHA-256 hash → active `sessions` + active `users` → immutable `req.auth` (`TenantContext`).
   - Centralized error middleware returning consistent JSON errors without production stack traces.
3. **Business Domains (Modular Monolith):**
   - `auth` & `profile/privacy`: registration, login, demo, password reset tokens, session lifecycle, profile updates, authenticated export/purge.
   - `ledger` & `recurring`: transaction CRUD, idempotency deduplication, recurring template scheduling/posting.
   - `budgets` & `notifications`: monthly overall & category limits, utilization, single-fire deduplicated threshold alerts.
   - `dashboard` & `reports`: IST period rollups, 6-month trend, daily/weekly/monthly/yearly summaries, formula-safe CSV export.
   - `admin`: bootstrap, admin login, least-privilege metrics/tenant status controls, category taxonomy toggles, ML model version activation, audit logs.
4. **Local AI/ML Domain (`server/aiEngine.ts`):**
   - Runs strictly in-process with zero external AI API calls on raw ledger data.
   - Category classifier: tenant history token matching + deterministic Indian-commerce keyword baseline + low-confidence fallback (`< 0.65` never auto-applied).
   - Forecaster: 3-month / 8-expense-transaction eligibility gate, weighted moving average, uncertainty bounds, category breakdown, budget overrun risk.
   - Recommendations/Anomalies: gated on minimum data (`>= 4` expense entries), dining spend delta & 10-day duplicate charge detection.
5. **Data Layer (4-Ring Multi-Tenant Isolation):**
   - Ring 1: Identity & TBAC (`requireAuth` + role check + uniform 404 on foreign object IDs).
   - Ring 2: `TenantScopedRepository` enforces `userId` parameter on all tenant reads/writes.
   - Ring 3: Tenant tables (`users`, `sessions`, `password_reset_tokens`, `transactions`, `recurring_templates`, `budgets`, `budget_category_limits`, `recommendations`, `notifications`) keyed by `user_id` with `ON DELETE CASCADE`.
   - Ring 4: Platform tables (`categories`, `model_versions`, `audit_logs`, `platform_config`).
