# Input Validation Rules

All untrusted request inputs (`req.body`, `req.query`, `req.params`, `req.headers`) are validated server-side in `server/validators/` before reaching services.

## Auth & Profile
- `email`: string, trimmed lowercase, valid email regex `/^[^\s@]+@[^\s@]+\.[^\s@]+$/`, max 254 chars.
- `password` / `newPassword`: string, min `10` chars, max `128` chars.
- `displayName`: string, trimmed non-empty, max `60` chars (on register defaults to email prefix if omitted).
- `notifBudgetAlerts`, `notifWeeklySummary`: optional booleans.

## Transactions & Recurring
- `type`: `'expense' | 'income'` (strictly validated on PATCH; defaults to `'expense'` on POST only when omitted or validated if provided).
- `amount`: finite number in INR `> 0` and `<= 100_000_000` (₹10 crore), rounded to integer paise (`Math.round(amount * 100) >= 1`).
- `dateIst`: valid calendar `YYYY-MM-DD` string (rejects invalid calendar dates like `2026-02-31`).
- `description`: non-empty trimmed string, `1..200` chars.
- `categoryName`: non-empty string matching a known category (or active category for new entries).
- `paymentMethod`: enum `'UPI' | 'Debit Card' | 'Credit Card' | 'NEFT' | 'IMPS' | 'Cash'`.
- `frequency`: enum `'monthly' | 'weekly'`.
- `Idempotency-Key`: optional trimmed header string, max `128` chars.

## Budgets & Insights
- `month` / `period`: valid calendar `YYYY-MM` string.
- `overallLimit` / `limit`: finite positive number `> 0` and `<= 100_000_000`.
- `alertThresholdPct`: integer clamped/validated in `50..100` (default `85`).
- Recommendation feedback `status`: enum `'helpful' | 'irrelevant' | 'dismissed'`.

## Admin
- `passcode`: string `>= 10` chars on bootstrap, non-empty on login.
- Tenant status change: `status` in `['active', 'suspended']`, `reason` trimmed string `3..300` chars.
- Category toggle: `isActive` boolean.
