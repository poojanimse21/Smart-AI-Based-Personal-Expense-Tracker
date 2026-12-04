# API Contract

Base path: `/api` (preserved to match existing `src/` frontend calls).  
Error format preserves `{ "success": false, "error": string, "message": string, "code": string, "errors"?: Array<{ field: string; message: string }> }` so `src/lib/api.ts` (`errBody.error`) remains compatible.

## Health
- `GET /api/health` — Public. Returns `{ ok: true, timezone: 'Asia/Kolkata', currency: 'INR' }`.

## Authentication
- `POST /api/auth/register` — Public (Rate limited). Body: `{ email, password, displayName? }`. `201 { token, user }`. Errors: `400`, `409`.
- `POST /api/auth/login` — Public (Rate limited). Body: `{ email, password }`. `200 { token, user }`. Errors: `400`, `401`, `403`.
- `POST /api/auth/demo` — Public (Rate limited). `200 { token, user }`. Errors: `404`.
- `POST /api/auth/reset-request` — Public (Rate limited). Body: `{ email }`. `200 { ok: true, message }`. Errors: `400`.
- `POST /api/auth/reset-confirm` — Public (Rate limited). Body: `{ token, newPassword }`. `200 { ok: true, message }`. Errors: `400`.
- `POST /api/auth/logout` — Auth (`user` or `admin`). Revokes current session. `200 { ok: true }`.
- `GET /api/auth/me` — Auth (`user` or `admin`). `200 { user }`.

## Profile & Privacy (`user` role)
- `PATCH /api/profile` — Auth `user`. Body: `{ displayName, notifBudgetAlerts?, notifWeeklySummary? }`. `200 { user }`.
- `POST /api/privacy/export` — Auth `user`. Body: `{ password? }` (required unless `isDemo`). `200 { exportedAt, account, transactions, budgets }`.
- `POST /api/privacy/delete` — Auth `user`. Body: `{ password }` (disallowed for demo). `200 { ok: true, message }`.

## Categories & Transactions (`user` role)
- `GET /api/categories` — Auth `user`. `200 { categories }`.
- `GET /api/transactions` — Auth `user`. Query: `search?, type?, category?, month?, sort?`. `200 { transactions }`.
- `POST /api/transactions` — Auth `user`. Header: `Idempotency-Key?`. Body: `{ type, amount, dateIst, description, categoryName, paymentMethod?, aiSuggestedCategory?, aiConfidence?, aiModelVersion? }`. `201 { transaction }` (or `200 { transaction, deduplicated: true }`).
- `PATCH /api/transactions/:id` — Auth `user` (owner). Body: partial `{ type, amount, dateIst, description, categoryName, paymentMethod }`. `200 { transaction }`. Errors: `400`, `404`.
- `DELETE /api/transactions/:id` — Auth `user` (owner). `200 { ok: true }`. Errors: `404`.

## Recurring Templates (`user` role)
- `GET /api/recurring` — Auth `user`. `200 { templates }`.
- `POST /api/recurring` — Auth `user`. Body: `{ type, amount, description, categoryName, paymentMethod?, frequency?, nextDueDate? }`. `201 { ok: true, id }`.
- `POST /api/recurring/:id/post` — Auth `user` (owner). `200 { ok: true, transactionId, nextDueDate }`. Errors: `404`, `409`.
- `DELETE /api/recurring/:id` — Auth `user` (owner). `200 { ok: true }`. Errors: `404`.

## Budgets (`user` role)
- `GET /api/budgets` — Auth `user`. Query: `month?` (`YYYY-MM`). `200 { budget }`.
- `PUT /api/budgets` — Auth `user`. Body: `{ month?, overallLimit, alertThresholdPct? }`. `200 { budget }`.
- `PUT /api/budgets/category` — Auth `user`. Body: `{ month?, categoryName, limit }`. `200 { budget }`.
- `DELETE /api/budgets/category/:id` — Auth `user` (owner). `200 { ok: true }`. Errors: `404`.

## Dashboard, AI, Insights & Notifications (`user` role)
- `GET /api/dashboard` — Auth `user`. Query: `period?` (`YYYY-MM`). `200 DashboardPayload`.
- `POST /api/ai/suggest-category` — Auth `user`. Body: `{ description, type? }`. `200 AISuggestionResult`.
- `GET /api/insights` — Auth `user`. Query: `period?` (`YYYY-MM`). `200 { forecast, recommendations }`.
- `PATCH /api/insights/recommendations/:id` — Auth `user` (owner). Body: `{ status: 'helpful' | 'irrelevant' | 'dismissed' }`. `200 { ok: true, status }`.
- `POST /api/notifications/read-all` — Auth `user`. `200 { ok: true }`.

## Reports (`user` role)
- `GET /api/reports` — Auth `user`. Query: `granularity?` (`daily | weekly | monthly | yearly`). `200 { granularity, summaries }`.
- `GET /api/reports/export.csv` — Auth `user`. `200 text/csv` attachment `rupeeledger-export-ist.csv`.

## Admin Portal (`admin` role except status/bootstrap/login)
- `GET /api/admin/status` — Public. `200 { configured, source }`.
- `POST /api/admin/bootstrap` — Public (Rate limited, one-time when unclaimed). Body: `{ passcode }`. `201 { token }`.
- `POST /api/admin/login` — Public (Rate limited). Body: `{ passcode }`. `200 { token }`.
- `GET /api/admin/overview` — Auth `admin`. `200 AdminOverviewPayload` (redacted tenant summaries, no raw descriptions).
- `PATCH /api/admin/tenants/:id/status` — Auth `admin`. Body: `{ status: 'active' | 'suspended', reason }`. `200 { ok: true }`.
- `PATCH /api/admin/categories/:id` — Auth `admin`. Body: `{ isActive: boolean }`. `200 { ok: true }`.
- `POST /api/admin/models/:version/activate` — Auth `admin`. `200 { ok: true }`.
