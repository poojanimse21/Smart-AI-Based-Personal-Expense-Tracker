# Deployment & Operations

## Environment Variables (`.env.example`)
- `PORT`: HTTP port (default `3000`)
- `NODE_ENV`: `development` or `production`
- `DB_PATH`: Optional SQLite file path (default `./rupeeledger.db`)
- `ADMIN_PASSCODE`: Optional operator passcode for `/api/admin/login` (if unset, Admin Portal uses one-time `/api/admin/bootstrap`)
- `GEMINI_API_KEY`: Optional AI Studio secret (unused for raw ledger categorization/forecasting, which stay strictly local)
- `APP_URL`: Optional hosted application base URL

## Local Development
```powershell
npm install
npm run dev
```
Open `http://localhost:3000/` in your browser (the server binds to `0.0.0.0:3000`).

## Production Build & Start
```powershell
npm run build
$env:NODE_ENV="production"
npm start
```
In production (`NODE_ENV=production` and `dist/` present), Express serves the built SPA assets from `dist/` and routes `/api/*` through the modular backend.

## Health Check & Logging
- Health endpoint: `GET /api/health` → `200 { ok: true, timezone: 'Asia/Kolkata', currency: 'INR' }`.
- Structured JSON request/error logs omit passwords, bearer tokens, reset tokens, and sensitive descriptions.
- Backups: Copy/snapshot `rupeeledger.db` (and `-wal` / `-shm` via SQLite backup API or checkpoint) per RPO `<= 24h`.
