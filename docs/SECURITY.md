# Security Policy & Controls

- **Password Hashing:** `crypto.scryptSync` with 16-byte random salt and 64-byte derived key, verified with `crypto.timingSafeEqual`. Passwords require at least 10 characters.
- **Session Handling:** 256-bit opaque random bearer tokens (`crypto.randomBytes(32)`) stored only as `SHA-256` hashes in `sessions` with 7-day TTL. Expired sessions are rejected and pruned.
- **Password Reset Tokens:** 192-bit random tokens stored as `SHA-256` hashes with 15-minute TTL and single-use `used_at` enforcement; confirming reset revokes all active user sessions. Reset requests always return a generic success response (no account enumeration).
- **Authorization & Tenant Isolation:**
  - Every protected endpoint uses `requireAuth()` or `requireAuth('user' | 'admin')`.
  - Client-supplied `userId`, `role`, or `status` are never trusted; identity is derived solely from verified session records.
  - All tenant reads/mutations go through `TenantScopedRepository` (`WHERE user_id = ?`). Cross-tenant object IDs return `404 Not Found`.
- **Rate Limiting:** Sliding-window rate limiter on `/api/auth/*`, `/api/admin/bootstrap`, and `/api/admin/login` (keyed by IP + path, HTTP `429`).
- **Security Headers & Body Limits:**
  - `app.disable('x-powered-by')`
  - `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`
  - JSON body limit capped at `512kb`.
- **CSV Formula-Injection Protection:** Cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` are prefixed with `'` and double-quote escaped (`neutralizeCsvCell`).
- **Sensitive Data Handling & Logging:**
  - Never return or log `password`, `password_hash`, raw bearer/reset tokens, `ADMIN_PASSCODE`, or `GEMINI_API_KEY`.
  - Admin overview returns tenant IDs, status, tier, and transaction counts only — zero raw transaction descriptions.
  - Raw ledger descriptions are never sent to external AI APIs.
- **Secrets Management:** `.env*` is gitignored; `.env.example` contains variable names only.
