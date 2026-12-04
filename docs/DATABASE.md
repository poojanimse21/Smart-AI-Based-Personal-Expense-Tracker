# Database Schema & Data Access Design

Engine: SQLite (`node:sqlite` `DatabaseSync`), `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`.  
Monetary values: Integer `paise` (`1 INR = 100 paise`) to prevent floating-point rounding drift.  
Timezone & dates: `date_ist` stored as ISO `YYYY-MM-DD` in `Asia/Kolkata`.

## Tenant-Scoped Entities (Ring 3 — `user_id` FK `ON DELETE CASCADE`)

1. **`users`**
   - `id TEXT PK`, `email TEXT UNIQUE NOT NULL`, `password_hash TEXT NOT NULL`, `display_name TEXT NOT NULL`, `role TEXT ('user'|'admin')`, `status TEXT ('active'|'suspended')`, `suspension_reason TEXT`, `plan_tier TEXT ('FREE_TIER')`, `currency TEXT ('INR')`, `timezone TEXT ('Asia/Kolkata')`, `is_demo INTEGER`, `notif_budget_alerts INTEGER`, `notif_weekly_summary INTEGER`, `created_at TEXT`.
2. **`sessions`**
   - `id TEXT PK`, `token_hash TEXT UNIQUE NOT NULL`, `user_id TEXT NOT NULL FK`, `role TEXT`, `expires_at TEXT NOT NULL`, `created_at TEXT`.
   - Index: `idx_sessions_user_id (user_id)`, `idx_sessions_expires_at (expires_at)`.
3. **`password_reset_tokens`**
   - `id TEXT PK`, `token_hash TEXT UNIQUE NOT NULL`, `user_id TEXT NOT NULL FK`, `expires_at TEXT NOT NULL`, `used_at TEXT`, `created_at TEXT`.
4. **`transactions`**
   - `id TEXT PK`, `user_id TEXT NOT NULL FK`, `type TEXT ('expense'|'income')`, `amount_paise INTEGER NOT NULL`, `date_ist TEXT NOT NULL`, `description TEXT NOT NULL`, `category_name TEXT NOT NULL`, `payment_method TEXT`, `ai_suggested_category TEXT`, `ai_confidence REAL`, `ai_model_version TEXT`, `ai_overridden INTEGER`, `idempotency_key TEXT`, `status TEXT ('posted'|'scheduled')`, `created_at TEXT`, `updated_at TEXT`.
   - Indexes: `idx_tx_user_date_cat (user_id, date_ist, category_name)`, partial unique `idx_tx_user_idempotency (user_id, idempotency_key) WHERE idempotency_key IS NOT NULL`.
5. **`recurring_templates`**
   - `id TEXT PK`, `user_id TEXT NOT NULL FK`, `type TEXT`, `amount_paise INTEGER`, `description TEXT`, `category_name TEXT`, `payment_method TEXT`, `frequency TEXT ('monthly'|'weekly')`, `next_due_date TEXT`, `last_posted_date TEXT`, `is_active INTEGER`, `created_at TEXT`.
6. **`budgets`**
   - `id TEXT PK`, `user_id TEXT NOT NULL FK`, `month TEXT`, `overall_limit_paise INTEGER`, `alert_threshold_pct INTEGER`, `alert_emitted INTEGER`, `created_at TEXT`, `updated_at TEXT`.
   - Constraint: `UNIQUE (user_id, month)`.
7. **`budget_category_limits`**
   - `id TEXT PK`, `budget_id TEXT NOT NULL FK -> budgets`, `user_id TEXT NOT NULL FK -> users`, `category_name TEXT`, `limit_paise INTEGER`, `alert_emitted INTEGER`.
   - Constraint: `UNIQUE (budget_id, category_name)`.
8. **`recommendations`**
   - `id TEXT PK`, `user_id TEXT NOT NULL FK`, `period TEXT`, `type TEXT`, `title TEXT`, `subtitle TEXT`, `explanation TEXT`, `confidence_pct INTEGER`, `status TEXT`, `model_version TEXT`, `created_at TEXT`.
   - Constraint: `UNIQUE (user_id, period, title)`.
9. **`notifications`**
   - `id TEXT PK`, `user_id TEXT NOT NULL FK`, `type TEXT`, `message TEXT`, `dedup_key TEXT`, `is_read INTEGER`, `created_at TEXT`.
   - Constraint: `UNIQUE (user_id, dedup_key)`.

## Platform-Level Entities (Ring 4)

10. **`categories`** — `id TEXT PK`, `name TEXT UNIQUE`, `type TEXT`, `is_active INTEGER`, `display_order INTEGER`.
11. **`model_versions`** — `version TEXT PK`, `task TEXT`, `accuracy_pct REAL`, `acceptance_rate_pct REAL`, `wape_pct REAL`, `status TEXT`, `deployed_at TEXT`.
12. **`audit_logs`** — `id TEXT PK`, `actor_id TEXT`, `action TEXT`, `target_type TEXT`, `target_id TEXT`, `outcome TEXT`, `reason TEXT`, `metadata_json TEXT`, `created_at TEXT`. Append-only at application layer; redacts PII/secrets.
13. **`platform_config`** — `key TEXT PK`, `value TEXT`. Stores `admin_password_hash` on first-run bootstrap.

## Deletion & Audit Strategy
- `POST /api/privacy/delete` executes a hard-delete of the `users` row inside a SQL transaction (`ON DELETE CASCADE` purges all tenant-scoped tables) and writes an `ACCOUNT_PURGE` record to `audit_logs`.
- Transactions and templates use hard-delete as expected by the UI and privacy deletion requirements.
