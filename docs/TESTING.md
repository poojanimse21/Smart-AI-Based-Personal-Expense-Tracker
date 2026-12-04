# Testing Strategy

Runner: Built-in Node test runner (`tsx --test`) with `node:assert/strict` and in-memory/temp-isolated SQLite test database.

## Priority Coverage Areas
1. **Authentication & Session Lifecycle (`tests/integration/api.test.ts`):**
   - Registration duplicate check (`409`), password length validation (`400`), login success/failure generic error (`401`), session logout revocation (`401` afterward), password reset single-use & session invalidation.
2. **Tenant Isolation & RBAC (Zero Cross-Tenant Exposure):**
   - User A cannot read, update, or delete User B's transactions, budgets, recurring templates, or recommendations (`404 Not Found`).
   - Normal `user` token cannot access `/api/admin/*` (`403 Forbidden`).
   - `admin` token cannot access `/api/transactions` or `/api/dashboard` (`403 Forbidden`).
   - Suspended user cannot log in or use existing sessions (`403 Forbidden`).
3. **Ledger Integrity & Business Rules (`tests/unit/validators.test.ts`, `tests/integration/api.test.ts`):**
   - `Idempotency-Key` prevents duplicate transaction creation.
   - Calendar date validation rejects `2026-02-31` and flags future IST dates as `scheduled` (excluded from posted totals/budgets).
   - Integer paise math avoids floating-point drift.
   - Budget progress recalculates on transaction create/patch/delete and deduplicates threshold notifications.
   - Recurring template posting creates 1 transaction, advances `nextDueDate`, and blocks duplicate posting (`409`).
   - CSV export neutralizes formula-injection prefixes (`=`, `+`, `-`, `@`).
4. **Local AI Engine (`tests/unit/aiEngine.test.ts`):**
   - Rule categorization returns high-confidence match; ambiguous input falls back to `isLowConfidence: true` and `suggestedCategory: null`.
   - Forecast cold-start gate suppresses estimates when `< 3` months or `< 8` expense transactions.
   - Recommendations suppressed when `< 4` expense transactions.

## Commands
- Typecheck: `npm run lint` (`tsc --noEmit`)
- Automated tests: `npm test` (`tsx --test tests/**/*.test.ts`)
- Production build: `npm run build` (`vite build`)
