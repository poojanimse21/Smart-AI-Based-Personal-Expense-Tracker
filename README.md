# RupeeLedger AI — Smart Personal Expense Tracker

Individual-focused personal finance web application for India (`INR`, `Asia/Kolkata` IST) with a modular Express/TypeScript backend, embedded SQLite persistence (`node:sqlite`), strict multi-tenant row isolation, and an in-process local AI categorization and forecasting engine.

## Tech Stack
- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons (`src/`)
- **Backend:** Node.js v24 (`node:sqlite`, `node:crypto`), Express 4, TypeScript (`tsx`)
- **Testing:** Built-in `node:test` runner via `tsx --test` (`tests/`)

## Prerequisites
- Node.js v24+ (for built-in `node:sqlite`)
- npm

## Installation & Environment Setup
```powershell
npm install
```
Optional environment variables are documented in [.env.example](.env.example). Never commit `.env*` files.

## Running Locally
```powershell
npm run dev
```
Open `http://localhost:3000/` in your browser.

## Verification & Testing
```powershell
npm run lint
npm test
npm run build
```

## Documentation
- AI Context, Requirements, Architecture, Database, Security & API Contract: [`/docs`](./docs/CONTEXT.md)
- API Specification: [`/docs/API_CONTRACT.md`](./docs/API_CONTRACT.md)

## Project Structure
```text
server.ts                 # Entrypoint (schema init, seed, HTTP listen)
server/
  app.ts                  # Express app + Vite/static SPA integration
  db.ts                   # SQLite connection, schema, password/token crypto, seed
  aiEngine.ts             # Local AI categorization, forecasting & recommendations
  config/                 # Environment configuration
  middleware/             # Auth/RBAC, security headers, rate limiter, error handler
  validators/             # Input validation rules
  repositories/           # Ring-2 tenant-scoped data access layer
  services/               # Business logic & transactions
  controllers/            # Thin HTTP request/response handlers
  routes/                 # Express route bindings (/api/*)
src/                      # React frontend
tests/                    # Unit & API integration tests
docs/                     # Persistent project context & engineering specs
```

## Production Build
```powershell
npm run build
$env:NODE_ENV="production"
npm start
```
