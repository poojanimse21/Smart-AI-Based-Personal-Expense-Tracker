# Backend Requirements (Derived from PRD v1.0)

Source: `public/assets/aistudio/Smart_AI_Personal_Expense_Tracker_PRD_v1_400e5a08.pdf`

| ID | Description | Source | Priority | Backend Impact | Status |
|---|---|---|---|---|---|
| REQ-001 | Register with unique email, validated password (min 10 chars), and display name. | FR-AUTH-01 | P0 | `POST /api/auth/register`, `users` table, validation, `audit_logs` | Implemented |
| REQ-002 | Authenticate users via secure password verification; generic error on failure; reject suspended accounts. | FR-AUTH-02 | P0 | `POST /api/auth/login`, `scrypt` verification, `sessions`, rate limiter | Implemented |
| REQ-003 | Password reset via time-limited single-use token without leaking account existence. | FR-AUTH-03 | P0 | `POST /api/auth/reset-request`, `/api/auth/reset-confirm`, `password_reset_tokens` | Implemented |
| REQ-004 | Expire inactive sessions and revoke session on logout; enforce token checks on protected routes. | FR-AUTH-04 | P0 | `POST /api/auth/logout`, `GET /api/auth/me`, `requireAuth` middleware | Implemented |
| REQ-005 | Demo workspace sign-in for non-admin sample tenant (`is_demo = 1`). | Frontend (`App.tsx`, `AuthView.tsx`) | ASSUMPTION | `POST /api/auth/demo` | Implemented |
| REQ-006 | Manage user profile (`displayName`) and notification preferences (`notifBudgetAlerts`, `notifWeeklySummary`). | FR-USER-01 | P0 | `PATCH /api/profile`, `users` columns | Implemented |
| REQ-007 | Authenticated JSON data export and permanent account purge (re-authenticated for non-demo users). | FR-USER-02 | P1 | `POST /api/privacy/export`, `POST /api/privacy/delete`, cascade delete + audit | Implemented |
| REQ-008 | Dashboard summary: period income, expenses, available balance, savings rate, category breakdown, 6-month trend, recent items. | FR-DASH-01..03, FR-ANALYTICS-01 | P0/P1 | `GET /api/dashboard`, period aggregation without divide-by-zero | Implemented |
| REQ-009 | Create, edit, and delete user-owned income/expense transactions with idempotency key deduplication and input bounds. | FR-TRANS-01..03 | P0 | `POST/PATCH/DELETE /api/transactions`, `Idempotency-Key`, validation | Implemented |
| REQ-010 | Search, filter (type, category, month), and deterministic sort on transaction history. | FR-TRANS-04 | P0 | `GET /api/transactions` | Implemented |
| REQ-011 | Recurring transaction templates/reminders with duplicate-post prevention and explicit posting to ledger. | FR-TRANS-05 | P1 | `GET/POST /api/recurring`, `POST /api/recurring/:id/post`, `DELETE /api/recurring/:id` | Implemented |
| REQ-012 | Local AI category suggestion with confidence score, tenant history personalization, and low-confidence fallback. | FR-AI-01, FR-AI-03 | P0 | `POST /api/ai/suggest-category`, `server/aiEngine.ts` | Implemented |
| REQ-013 | Capture AI suggestion & user override metadata (`aiSuggestedCategory`, `aiConfidence`, `aiModelVersion`, `aiOverridden`). | FR-AI-02 | P1 | `transactions` AI provenance columns + admin acceptance rate | Implemented |
| REQ-014 | Data-sufficiency-gated monthly and category expense forecast with uncertainty bounds and budget overrun risk. | FR-PRED-01..03 | P1 | `computeMonthlyForecast`, `GET /api/insights`, `GET /api/dashboard` | Implemented |
| REQ-015 | Explainable saving recommendations and anomaly detection (suppressed for low-data users) with user feedback/dismissal. | FR-ANALYTICS-02 | P1 | `syncRecommendations`, `PATCH /api/insights/recommendations/:id` | Implemented |
| REQ-016 | Monthly overall budget and category-wise spending limits with automatic recalculation and deduplicated alerts. | FR-BUDGET-01..03, FR-NOTIF-01 | P0/P1 | `GET/PUT /api/budgets`, `PUT/DELETE /api/budgets/category`, `POST /api/notifications/read-all` | Implemented |
| REQ-017 | Period summaries (daily/weekly/monthly/yearly) and authenticated CSV export with formula-injection neutralization. | FR-REPORT-01..02 | P1 | `GET /api/reports`, `GET /api/reports/export.csv` | Implemented |
| REQ-018 | Separate admin portal authentication (env passcode or one-time bootstrap) with strict RBAC separation. | FR-ADMIN-01 | P0 | `GET /api/admin/status`, `POST /api/admin/bootstrap`, `POST /api/admin/login` | Implemented |
| REQ-019 | Admin governance: redacted overview metrics, suspend/reactivate tenant with mandatory reason, toggle system categories, activate AI model versions, immutable audit logs. | FR-ADMIN-02..04 | P0/P1 | `GET /api/admin/overview`, `PATCH /api/admin/tenants/:id/status`, `PATCH /api/admin/categories/:id`, `POST /api/admin/models/:version/activate` | Implemented |
