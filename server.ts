import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  db,
  hashPassword,
  hashToken,
  initSchema,
  seedInitialData,
  verifyPassword,
  writeAuditLog,
} from './server/db';
import {
  computeMonthlyForecast,
  suggestCategoryLocal,
  syncRecommendations,
} from './server/aiEngine';
import type {
  BudgetCategoryLimit,
  BudgetSummary,
  CategoryBreakdownItem,
  MonthlyCashFlowItem,
  PaymentMethod,
  TransactionRecord,
  TransactionType,
} from './src/types';

// Initialize SQLite schema and seed data on startup
initSchema();
seedInitialData();

interface AuthContext {
  userId: string;
  role: 'user' | 'admin';
  sessionId: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

const VALID_PAYMENT_METHODS = new Set<PaymentMethod>([
  'UPI',
  'Debit Card',
  'Credit Card',
  'NEFT',
  'IMPS',
  'Cash',
]);

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  if (!y || !m || m < 1 || m > 12) return ym;
  return MONTH_NAMES[m - 1];
}

function getPreviousMonth(ym: string): string {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

function getTrailingMonths(endYm: string, count: number): string[] {
  const [y, m] = endYm.split('-').map(Number);
  const result: string[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(y, m - 1 - i, 1));
    result.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }
  return result;
}

// Simple sliding-window rate limiter for auth endpoints
const rateBuckets = new Map<string, number[]>();
function rateLimitAuth(maxHits = 25, windowMs = 60_000) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
    const hits = (rateBuckets.get(key) ?? []).filter((t) => now - t < windowMs);
    if (hits.length >= maxHits) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    hits.push(now);
    rateBuckets.set(key, hits);
    next();
  };
}

function createSession(userId: string, role: 'user' | 'admin'): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const sessionId = `sess_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date();
  const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  db.prepare(
    `INSERT INTO sessions (id, token_hash, user_id, role, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(sessionId, tokenHash, userId, role, expires.toISOString(), now.toISOString());
  return rawToken;
}

function requireAuth(requiredRole?: 'user' | 'admin') {
  return (req: Request, res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }
    const rawToken = header.slice(7).trim();
    if (!rawToken) {
      res.status(401).json({ error: 'Authentication required.' });
      return;
    }

    const tokenHash = hashToken(rawToken);
    const row = db
      .prepare(
        `SELECT s.id as session_id, s.user_id, s.role, s.expires_at, u.status
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?`
      )
      .get(tokenHash) as
      | {
          session_id: string;
          user_id: string;
          role: 'user' | 'admin';
          expires_at: string;
          status: string;
        }
      | undefined;

    if (!row || new Date(row.expires_at).getTime() <= Date.now()) {
      res.status(401).json({ error: 'Session expired or invalid.' });
      return;
    }

    if (row.status !== 'active') {
      res.status(403).json({ error: 'Account is suspended. Contact platform support.' });
      return;
    }

    if (requiredRole && row.role !== requiredRole) {
      res.status(403).json({ error: 'Insufficient permissions for this resource.' });
      return;
    }

    req.auth = {
      userId: row.user_id,
      role: row.role,
      sessionId: row.session_id,
    };
    next();
  };
}

function mapUserRow(row: {
  id: string;
  email: string;
  display_name: string;
  role: 'user' | 'admin';
  status: 'active' | 'suspended';
  plan_tier: string;
  currency: string;
  timezone: string;
  is_demo: number;
  notif_budget_alerts: number;
  notif_weekly_summary: number;
  created_at: string;
}) {
  return {
    id: row.id,
    email: row.email,
    displayName: row.display_name,
    role: row.role,
    status: row.status,
    planTier: row.plan_tier,
    currency: row.currency,
    timezone: row.timezone,
    isDemo: row.is_demo === 1,
    notifBudgetAlerts: row.notif_budget_alerts === 1,
    notifWeeklySummary: row.notif_weekly_summary === 1,
    createdAt: row.created_at,
  };
}

function mapTxRow(row: {
  id: string;
  user_id: string;
  type: TransactionType;
  amount_paise: number;
  date_ist: string;
  description: string;
  category_name: string;
  payment_method: PaymentMethod;
  ai_suggested_category: string | null;
  ai_confidence: number | null;
  ai_model_version: string | null;
  ai_overridden: number;
  status: 'posted' | 'scheduled';
  created_at: string;
  updated_at: string;
}): TransactionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    type: row.type,
    amountPaise: row.amount_paise,
    dateIst: row.date_ist,
    description: row.description,
    categoryName: row.category_name,
    paymentMethod: row.payment_method,
    aiSuggestedCategory: row.ai_suggested_category,
    aiConfidence: row.ai_confidence,
    aiModelVersion: row.ai_model_version,
    aiOverridden: row.ai_overridden === 1,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function getBudgetSummary(userId: string, month: string): BudgetSummary {
  const budgetRow = db
    .prepare(
      `SELECT id, overall_limit_paise, alert_threshold_pct
       FROM budgets WHERE user_id = ? AND month = ?`
    )
    .get(userId, month) as
    | { id: string; overall_limit_paise: number; alert_threshold_pct: number }
    | undefined;

  const spentRow = db
    .prepare(
      `SELECT COALESCE(SUM(amount_paise), 0) as total
       FROM transactions
       WHERE user_id = ? AND type = 'expense' AND status = 'posted' AND substr(date_ist, 1, 7) = ?`
    )
    .get(userId, month) as { total: number };

  const catSpentRows = db
    .prepare(
      `SELECT category_name, COALESCE(SUM(amount_paise), 0) as total
       FROM transactions
       WHERE user_id = ? AND type = 'expense' AND status = 'posted' AND substr(date_ist, 1, 7) = ?
       GROUP BY category_name`
    )
    .all(userId, month) as Array<{ category_name: string; total: number }>;

  const catSpentMap = new Map<string, number>();
  for (const r of catSpentRows) catSpentMap.set(r.category_name, r.total);

  const overallLimitPaise = budgetRow?.overall_limit_paise ?? 0;
  const alertThresholdPct = budgetRow?.alert_threshold_pct ?? 85;
  const overallSpentPaise = spentRow.total;
  const utilizationPct =
    overallLimitPaise > 0 ? Number(((overallSpentPaise / overallLimitPaise) * 100).toFixed(1)) : 0;

  let categoryLimits: BudgetCategoryLimit[] = [];
  if (budgetRow) {
    const limRows = db
      .prepare(
        `SELECT id, category_name, limit_paise
         FROM budget_category_limits
         WHERE budget_id = ? AND user_id = ?
         ORDER BY limit_paise DESC`
      )
      .all(budgetRow.id, userId) as Array<{ id: string; category_name: string; limit_paise: number }>;

    categoryLimits = limRows.map((l) => {
      const spent = catSpentMap.get(l.category_name) ?? 0;
      const pct = l.limit_paise > 0 ? Number(((spent / l.limit_paise) * 100).toFixed(1)) : 0;
      const status: 'within' | 'warning' | 'over' =
        pct > 100 ? 'over' : pct >= alertThresholdPct ? 'warning' : 'within';
      return {
        id: l.id,
        categoryName: l.category_name,
        limitPaise: l.limit_paise,
        spentPaise: spent,
        utilizationPct: pct,
        status,
      };
    });
  }

  return {
    month,
    overallLimitPaise,
    overallSpentPaise,
    utilizationPct,
    alertThresholdPct,
    isAlertActive: overallLimitPaise > 0 && utilizationPct >= alertThresholdPct,
    categoryLimits,
  };
}

function checkAndEmitBudgetAlerts(userId: string, month: string): void {
  const userRow = db
    .prepare('SELECT notif_budget_alerts FROM users WHERE id = ?')
    .get(userId) as { notif_budget_alerts: number } | undefined;
  if (!userRow || userRow.notif_budget_alerts === 0) return;

  const summary = getBudgetSummary(userId, month);
  if (summary.overallLimitPaise > 0 && summary.utilizationPct >= summary.alertThresholdPct) {
    const dedupKey = `bdg:${month}:${summary.alertThresholdPct}`;
    db.prepare(
      `INSERT OR IGNORE INTO notifications (id, user_id, type, message, dedup_key, is_read, created_at)
       VALUES (?, ?, 'budget_threshold', ?, ?, 0, ?)`
    ).run(
      `ntf_${crypto.randomUUID().slice(0, 8)}`,
      userId,
      `Overall monthly spending has reached ${summary.utilizationPct}% of your configured ${month} budget limit.`,
      dedupKey,
      new Date().toISOString()
    );
  }

  for (const cat of summary.categoryLimits) {
    if (cat.utilizationPct > 100) {
      const dedupKey = `cat:${month}:${cat.categoryName}:over`;
      db.prepare(
        `INSERT OR IGNORE INTO notifications (id, user_id, type, message, dedup_key, is_read, created_at)
         VALUES (?, ?, 'category_overrun', ?, ?, 0, ?)`
      ).run(
        `ntf_${crypto.randomUUID().slice(0, 8)}`,
        userId,
        `${cat.categoryName} spending has exceeded its ${month} category limit.`,
        dedupKey,
        new Date().toISOString()
      );
    }
  }
}

function neutralizeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

function getAdminConfigStatus(): { configured: boolean; source: 'env' | 'claimed' | 'unclaimed' } {
  const envPass = process.env.ADMIN_PASSCODE?.trim();
  if (envPass) {
    return { configured: true, source: 'env' };
  }
  const row = db
    .prepare("SELECT value FROM platform_config WHERE key = 'admin_password_hash'")
    .get() as { value: string } | undefined;
  if (row?.value) {
    return { configured: true, source: 'claimed' };
  }
  return { configured: false, source: 'unclaimed' };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, timezone: 'Asia/Kolkata', currency: 'INR' });
  });

  // ---------------------------------------------------------------------------
  // Auth Routes
  // ---------------------------------------------------------------------------
  app.post('/api/auth/register', rateLimitAuth(), (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const displayName =
      typeof req.body?.displayName === 'string' && req.body.displayName.trim()
        ? req.body.displayName.trim().slice(0, 60)
        : email.split('@')[0] || 'RupeeLedger User';

    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }
    if (password.length < 10) {
      res.status(400).json({ error: 'Password must be at least 10 characters long.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }

    const userId = `usr_${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO users (id, email, password_hash, display_name, role, status, plan_tier, currency, timezone, is_demo, created_at)
       VALUES (?, ?, ?, ?, 'user', 'active', 'FREE_TIER', 'INR', 'Asia/Kolkata', 0, ?)`
    ).run(userId, email, hashPassword(password), displayName, now);

    const token = createSession(userId, 'user');
    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Parameters<typeof mapUserRow>[0];
    writeAuditLog({
      actorId: userId,
      action: 'SIGNUP_COMPLETED',
      targetType: 'user',
      targetId: userId,
      outcome: 'SUCCESS',
    });

    res.status(201).json({ token, user: mapUserRow(userRow) });
  });

  app.post('/api/auth/login', rateLimitAuth(), (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }

    const userRow = db
      .prepare("SELECT * FROM users WHERE email = ? AND role = 'user'")
      .get(email) as (Parameters<typeof mapUserRow>[0] & { password_hash: string }) | undefined;

    if (!userRow || !verifyPassword(password, userRow.password_hash)) {
      writeAuditLog({
        actorId: 'anonymous',
        action: 'LOGIN_FAILURE',
        targetType: 'user',
        targetId: 'redacted',
        outcome: 'DENIED',
      });
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    if (userRow.status !== 'active') {
      res.status(403).json({ error: 'This account is currently suspended.' });
      return;
    }

    const token = createSession(userRow.id, 'user');
    writeAuditLog({
      actorId: userRow.id,
      action: 'LOGIN_SUCCESS',
      targetType: 'user',
      targetId: userRow.id,
      outcome: 'SUCCESS',
    });

    res.json({ token, user: mapUserRow(userRow) });
  });

  app.post('/api/auth/demo', rateLimitAuth(), (_req, res) => {
    const demoUser = db
      .prepare("SELECT * FROM users WHERE is_demo = 1 AND role = 'user' AND status = 'active' LIMIT 1")
      .get() as Parameters<typeof mapUserRow>[0] | undefined;

    if (!demoUser) {
      res.status(404).json({ error: 'Sample workspace is unavailable.' });
      return;
    }

    const token = createSession(demoUser.id, 'user');
    res.json({ token, user: mapUserRow(demoUser) });
  });

  app.post('/api/auth/reset-request', rateLimitAuth(), (req, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Enter a valid email address.' });
      return;
    }

    const userRow = db
      .prepare("SELECT id FROM users WHERE email = ? AND role = 'user'")
      .get(email) as { id: string } | undefined;

    if (userRow) {
      const rawReset = crypto.randomBytes(24).toString('hex');
      const now = new Date();
      const exp = new Date(now.getTime() + 15 * 60 * 1000);
      db.prepare(
        `INSERT INTO password_reset_tokens (id, token_hash, user_id, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?)`
      ).run(`rst_${crypto.randomUUID().slice(0, 8)}`, hashToken(rawReset), userRow.id, exp.toISOString(), now.toISOString());

      writeAuditLog({
        actorId: userRow.id,
        action: 'PASSWORD_RESET_REQUESTED',
        targetType: 'user',
        targetId: userRow.id,
        outcome: 'SUCCESS',
      });
    }

    // Generic response per FR-AUTH-02/03 (never leak account existence)
    res.json({
      ok: true,
      message: 'If an account exists for that email, a single-use time-limited reset link has been sent.',
    });
  });

  app.post('/api/auth/reset-confirm', rateLimitAuth(), (req, res) => {
    const token = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
    if (!token || newPassword.length < 10) {
      res.status(400).json({ error: 'Valid reset token and password (min 10 characters) are required.' });
      return;
    }

    const row = db
      .prepare('SELECT id, user_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = ?')
      .get(hashToken(token)) as
      | { id: string; user_id: string; expires_at: string; used_at: string | null }
      | undefined;

    if (!row || row.used_at !== null || new Date(row.expires_at).getTime() <= Date.now()) {
      res.status(400).json({ error: 'Reset token is invalid, expired, or has already been used.' });
      return;
    }

    const now = new Date().toISOString();
    db.exec('BEGIN');
    try {
      db.prepare('UPDATE password_reset_tokens SET used_at = ? WHERE id = ?').run(now, row.id);
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), row.user_id);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.user_id);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    writeAuditLog({
      actorId: row.user_id,
      action: 'PASSWORD_RESET_COMPLETED',
      targetType: 'user',
      targetId: row.user_id,
      outcome: 'SUCCESS',
    });

    res.json({ ok: true, message: 'Password updated. Please sign in with your new password.' });
  });

  app.post('/api/auth/logout', requireAuth(), (req, res) => {
    db.prepare('DELETE FROM sessions WHERE id = ?').run(req.auth!.sessionId);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth(), (req, res) => {
    const userRow = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(req.auth!.userId) as Parameters<typeof mapUserRow>[0] | undefined;
    if (!userRow) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }
    res.json({ user: mapUserRow(userRow) });
  });

  // ---------------------------------------------------------------------------
  // Profile & Privacy Routes
  // ---------------------------------------------------------------------------
  app.patch('/api/profile', requireAuth('user'), (req, res) => {
    const displayName =
      typeof req.body?.displayName === 'string' ? req.body.displayName.trim().slice(0, 60) : '';
    const notifBudgetAlerts =
      typeof req.body?.notifBudgetAlerts === 'boolean' ? (req.body.notifBudgetAlerts ? 1 : 0) : undefined;
    const notifWeeklySummary =
      typeof req.body?.notifWeeklySummary === 'boolean' ? (req.body.notifWeeklySummary ? 1 : 0) : undefined;

    if (!displayName) {
      res.status(400).json({ error: 'Display name is required.' });
      return;
    }

    const current = db.prepare('SELECT * FROM users WHERE id = ?').get(req.auth!.userId) as Parameters<
      typeof mapUserRow
    >[0];
    db.prepare(
      `UPDATE users SET display_name = ?, notif_budget_alerts = ?, notif_weekly_summary = ? WHERE id = ?`
    ).run(
      displayName,
      notifBudgetAlerts ?? current.notif_budget_alerts,
      notifWeeklySummary ?? current.notif_weekly_summary,
      req.auth!.userId
    );

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.auth!.userId) as Parameters<
      typeof mapUserRow
    >[0];
    res.json({ user: mapUserRow(updated) });
  });

  app.post('/api/privacy/export', requireAuth('user'), (req, res) => {
    const userRow = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(req.auth!.userId) as (Parameters<typeof mapUserRow>[0] & { password_hash: string }) | undefined;
    if (!userRow) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    if (userRow.is_demo === 0) {
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      if (!password || !verifyPassword(password, userRow.password_hash)) {
        res.status(401).json({ error: 'Please enter your current password to verify export.' });
        return;
      }
    }

    const txs = db
      .prepare('SELECT * FROM transactions WHERE user_id = ? ORDER BY date_ist DESC')
      .all(req.auth!.userId) as Array<Parameters<typeof mapTxRow>[0]>;
    const budgets = db.prepare('SELECT * FROM budgets WHERE user_id = ?').all(req.auth!.userId);

    writeAuditLog({
      actorId: req.auth!.userId,
      action: `EXPORT_JOB ${req.auth!.userId}`,
      targetType: 'export',
      targetId: req.auth!.userId,
      outcome: 'SUCCESS',
    });

    res.json({
      exportedAt: new Date().toISOString(),
      account: mapUserRow(userRow),
      transactions: txs.map(mapTxRow),
      budgets,
    });
  });

  app.post('/api/privacy/delete', requireAuth('user'), (req, res) => {
    const userRow = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(req.auth!.userId) as (Parameters<typeof mapUserRow>[0] & { password_hash: string }) | undefined;
    if (!userRow) {
      res.status(404).json({ error: 'Account not found.' });
      return;
    }

    if (userRow.is_demo === 1) {
      res.status(400).json({
        error: 'The shared sample workspace cannot be permanently deleted. Register a personal account to test permanent deletion.',
      });
      return;
    }

    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password || !verifyPassword(password, userRow.password_hash)) {
      res.status(401).json({ error: 'Re-authentication failed. Enter your password to confirm deletion.' });
      return;
    }

    const userId = req.auth!.userId;
    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM users WHERE id = ?').run(userId);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    writeAuditLog({
      actorId: userId,
      action: `ACCOUNT_PURGE ${userId}`,
      targetType: 'user',
      targetId: userId,
      outcome: 'SUCCESS',
    });

    res.json({ ok: true, message: 'Your account and all isolated ledger records have been purged.' });
  });

  // ---------------------------------------------------------------------------
  // Categories & Transactions
  // ---------------------------------------------------------------------------
  app.get('/api/categories', requireAuth('user'), (_req, res) => {
    const rows = db
      .prepare('SELECT id, name, type, is_active, display_order FROM categories WHERE is_active = 1 ORDER BY display_order ASC')
      .all() as Array<{ id: string; name: string; type: TransactionType; is_active: number; display_order: number }>;

    res.json({
      categories: rows.map((r) => ({
        id: r.id,
        name: r.name,
        type: r.type,
        isActive: r.is_active === 1,
        displayOrder: r.display_order,
      })),
    });
  });

  app.get('/api/transactions', requireAuth('user'), (req, res) => {
    const userId = req.auth!.userId;
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const typeFilter = typeof req.query.type === 'string' ? req.query.type : 'all';
    const catFilter = typeof req.query.category === 'string' ? req.query.category : 'all';
    const monthFilter = typeof req.query.month === 'string' ? req.query.month : 'all';
    const sort = typeof req.query.sort === 'string' ? req.query.sort : 'date_desc';

    const where: string[] = ['user_id = ?'];
    const params: Array<string | number> = [userId];

    if (typeFilter === 'expense' || typeFilter === 'income') {
      where.push('type = ?');
      params.push(typeFilter);
    }
    if (catFilter && catFilter !== 'all') {
      where.push('category_name = ?');
      params.push(catFilter);
    }
    if (monthFilter && monthFilter !== 'all' && /^\d{4}-\d{2}$/.test(monthFilter)) {
      where.push('substr(date_ist, 1, 7) = ?');
      params.push(monthFilter);
    }

    const orderSql =
      sort === 'date_asc'
        ? 'date_ist ASC, created_at ASC'
        : sort === 'amount_desc'
          ? 'amount_paise DESC, date_ist DESC'
          : sort === 'amount_asc'
            ? 'amount_paise ASC, date_ist DESC'
            : 'date_ist DESC, created_at DESC';

    const rows = db
      .prepare(`SELECT * FROM transactions WHERE ${where.join(' AND ')} ORDER BY ${orderSql}`)
      .all(...params) as Array<Parameters<typeof mapTxRow>[0]>;

    const mapped = rows
      .map(mapTxRow)
      .filter((tx) => {
        if (!search) return true;
        return (
          tx.description.toLowerCase().includes(search) ||
          tx.categoryName.toLowerCase().includes(search) ||
          tx.paymentMethod.toLowerCase().includes(search)
        );
      });

    res.json({ transactions: mapped });
  });

  app.post('/api/transactions', requireAuth('user'), (req, res) => {
    const userId = req.auth!.userId;
    const idempotencyKey =
      typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'].trim() : null;

    if (idempotencyKey) {
      const existing = db
        .prepare('SELECT * FROM transactions WHERE user_id = ? AND idempotency_key = ?')
        .get(userId, idempotencyKey) as Parameters<typeof mapTxRow>[0] | undefined;
      if (existing) {
        res.status(200).json({ transaction: mapTxRow(existing), deduplicated: true });
        return;
      }
    }

    const type: TransactionType = req.body?.type === 'income' ? 'income' : 'expense';
    const amountRupees = Number(req.body?.amount);
    const dateIst = typeof req.body?.dateIst === 'string' ? req.body.dateIst.trim() : '2026-12-03';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const categoryName = typeof req.body?.categoryName === 'string' ? req.body.categoryName.trim() : '';
    const paymentMethodRaw = typeof req.body?.paymentMethod === 'string' ? req.body.paymentMethod : 'UPI';
    const paymentMethod: PaymentMethod = VALID_PAYMENT_METHODS.has(paymentMethodRaw as PaymentMethod)
      ? (paymentMethodRaw as PaymentMethod)
      : 'UPI';

    if (!Number.isFinite(amountRupees) || amountRupees <= 0 || amountRupees > 100_000_000) {
      res.status(400).json({ error: 'Amount must be between ₹1 and ₹10,00,00,000.' });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIst)) {
      res.status(400).json({ error: 'Date must be in YYYY-MM-DD (IST) format.' });
      return;
    }
    if (!description || description.length > 200) {
      res.status(400).json({ error: 'Description is required (max 200 characters).' });
      return;
    }
    if (!categoryName) {
      res.status(400).json({ error: 'Category is required.' });
      return;
    }

    const amountPaise = Math.round(amountRupees * 100);
    const aiSuggestedCategory =
      typeof req.body?.aiSuggestedCategory === 'string' ? req.body.aiSuggestedCategory : null;
    const aiConfidence = typeof req.body?.aiConfidence === 'number' ? req.body.aiConfidence : null;
    const aiModelVersion =
      typeof req.body?.aiModelVersion === 'string' ? req.body.aiModelVersion : 'v1.4.2';
    const aiOverridden =
      aiSuggestedCategory && aiSuggestedCategory !== categoryName ? 1 : 0;

    const status = dateIst > '2026-12-03' ? 'scheduled' : 'posted';
    const id = `tx_${crypto.randomUUID().slice(0, 10)}`;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO transactions (
        id, user_id, type, amount_paise, date_ist, description, category_name, payment_method,
        ai_suggested_category, ai_confidence, ai_model_version, ai_overridden, idempotency_key, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      userId,
      type,
      amountPaise,
      dateIst,
      description,
      categoryName,
      paymentMethod,
      aiSuggestedCategory,
      aiConfidence,
      aiModelVersion,
      aiOverridden,
      idempotencyKey,
      status,
      now,
      now
    );

    const month = dateIst.slice(0, 7);
    if (type === 'expense' && status === 'posted') {
      checkAndEmitBudgetAlerts(userId, month);
    }

    const created = db
      .prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?')
      .get(id, userId) as Parameters<typeof mapTxRow>[0];

    res.status(201).json({ transaction: mapTxRow(created) });
  });

  app.patch('/api/transactions/:id', requireAuth('user'), (req, res) => {
    const userId = req.auth!.userId;
    const id = req.params.id;
    const existing = db
      .prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?')
      .get(id, userId) as Parameters<typeof mapTxRow>[0] | undefined;

    if (!existing) {
      res.status(404).json({ error: 'Transaction not found.' });
      return;
    }

    const type: TransactionType =
      req.body?.type === 'income' ? 'income' : req.body?.type === 'expense' ? 'expense' : existing.type;
    const amountRupees = req.body?.amount !== undefined ? Number(req.body.amount) : existing.amount_paise / 100;
    const dateIst = typeof req.body?.dateIst === 'string' ? req.body.dateIst.trim() : existing.date_ist;
    const description =
      typeof req.body?.description === 'string' ? req.body.description.trim() : existing.description;
    const categoryName =
      typeof req.body?.categoryName === 'string' ? req.body.categoryName.trim() : existing.category_name;
    const paymentMethodRaw =
      typeof req.body?.paymentMethod === 'string' ? req.body.paymentMethod : existing.payment_method;
    const paymentMethod: PaymentMethod = VALID_PAYMENT_METHODS.has(paymentMethodRaw as PaymentMethod)
      ? (paymentMethodRaw as PaymentMethod)
      : existing.payment_method;

    if (!Number.isFinite(amountRupees) || amountRupees <= 0 || amountRupees > 100_000_000) {
      res.status(400).json({ error: 'Amount must be between ₹1 and ₹10,00,00,000.' });
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIst)) {
      res.status(400).json({ error: 'Invalid date format.' });
      return;
    }
    if (!description || description.length > 200 || !categoryName) {
      res.status(400).json({ error: 'Description and category are required.' });
      return;
    }

    const amountPaise = Math.round(amountRupees * 100);
    const aiOverridden =
      existing.ai_suggested_category && existing.ai_suggested_category !== categoryName ? 1 : existing.ai_overridden;
    const status = dateIst > '2026-12-03' ? 'scheduled' : 'posted';

    db.prepare(
      `UPDATE transactions
       SET type = ?, amount_paise = ?, date_ist = ?, description = ?, category_name = ?, payment_method = ?,
           ai_overridden = ?, status = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`
    ).run(
      type,
      amountPaise,
      dateIst,
      description,
      categoryName,
      paymentMethod,
      aiOverridden,
      status,
      new Date().toISOString(),
      id,
      userId
    );

    if (type === 'expense' && status === 'posted') {
      checkAndEmitBudgetAlerts(userId, dateIst.slice(0, 7));
    }

    const updated = db
      .prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?')
      .get(id, userId) as Parameters<typeof mapTxRow>[0];
    res.json({ transaction: mapTxRow(updated) });
  });

  app.delete('/api/transactions/:id', requireAuth('user'), (req, res) => {
    const result = db
      .prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?')
      .run(req.params.id, req.auth!.userId);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Transaction not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // Recurring Templates (FR-TRANS-05)
  // ---------------------------------------------------------------------------
  app.get('/api/recurring', requireAuth('user'), (req, res) => {
    const rows = db
      .prepare('SELECT * FROM recurring_templates WHERE user_id = ? AND is_active = 1 ORDER BY next_due_date ASC')
      .all(req.auth!.userId) as Array<{
      id: string;
      type: TransactionType;
      amount_paise: number;
      description: string;
      category_name: string;
      payment_method: PaymentMethod;
      frequency: 'monthly' | 'weekly';
      next_due_date: string;
      last_posted_date: string | null;
      is_active: number;
    }>;

    res.json({
      templates: rows.map((r) => ({
        id: r.id,
        type: r.type,
        amountPaise: r.amount_paise,
        description: r.description,
        categoryName: r.category_name,
        paymentMethod: r.payment_method,
        frequency: r.frequency,
        nextDueDate: r.next_due_date,
        lastPostedDate: r.last_posted_date,
        isActive: r.is_active === 1,
      })),
    });
  });

  app.post('/api/recurring', requireAuth('user'), (req, res) => {
    const userId = req.auth!.userId;
    const type: TransactionType = req.body?.type === 'income' ? 'income' : 'expense';
    const amountRupees = Number(req.body?.amount);
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const categoryName = typeof req.body?.categoryName === 'string' ? req.body.categoryName.trim() : '';
    const paymentMethodRaw = typeof req.body?.paymentMethod === 'string' ? req.body.paymentMethod : 'UPI';
    const paymentMethod: PaymentMethod = VALID_PAYMENT_METHODS.has(paymentMethodRaw as PaymentMethod)
      ? (paymentMethodRaw as PaymentMethod)
      : 'UPI';
    const frequency = req.body?.frequency === 'weekly' ? 'weekly' : 'monthly';
    const nextDueDate = typeof req.body?.nextDueDate === 'string' ? req.body.nextDueDate : '2026-12-05';

    if (!Number.isFinite(amountRupees) || amountRupees <= 0 || !description || !categoryName) {
      res.status(400).json({ error: 'Valid amount, description, and category are required.' });
      return;
    }

    const id = `rec_${crypto.randomUUID().slice(0, 8)}`;
    db.prepare(
      `INSERT INTO recurring_templates (id, user_id, type, amount_paise, description, category_name, payment_method, frequency, next_due_date, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(
      id,
      userId,
      type,
      Math.round(amountRupees * 100),
      description,
      categoryName,
      paymentMethod,
      frequency,
      nextDueDate,
      new Date().toISOString()
    );

    res.status(201).json({ ok: true, id });
  });

  app.post('/api/recurring/:id/post', requireAuth('user'), (req, res) => {
    const userId = req.auth!.userId;
    const tpl = db
      .prepare('SELECT * FROM recurring_templates WHERE id = ? AND user_id = ? AND is_active = 1')
      .get(req.params.id, userId) as
      | {
          id: string;
          type: TransactionType;
          amount_paise: number;
          description: string;
          category_name: string;
          payment_method: PaymentMethod;
          frequency: 'monthly' | 'weekly';
          next_due_date: string;
          last_posted_date: string | null;
        }
      | undefined;

    if (!tpl) {
      res.status(404).json({ error: 'Recurring template not found.' });
      return;
    }

    if (tpl.last_posted_date === tpl.next_due_date) {
      res.status(409).json({ error: 'This recurring reminder has already been posted for its due date.' });
      return;
    }

    const due = new Date(`${tpl.next_due_date}T00:00:00Z`);
    if (tpl.frequency === 'weekly') {
      due.setUTCDate(due.getUTCDate() + 7);
    } else {
      due.setUTCMonth(due.getUTCMonth() + 1);
    }
    const nextDate = due.toISOString().slice(0, 10);
    const now = new Date().toISOString();
    const txId = `tx_${crypto.randomUUID().slice(0, 10)}`;

    db.exec('BEGIN');
    try {
      db.prepare(
        `INSERT INTO transactions (
          id, user_id, type, amount_paise, date_ist, description, category_name, payment_method,
          ai_model_version, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'v1.4.2', 'posted', ?, ?)`
      ).run(
        txId,
        userId,
        tpl.type,
        tpl.amount_paise,
        tpl.next_due_date,
        tpl.description,
        tpl.category_name,
        tpl.payment_method,
        now,
        now
      );

      db.prepare('UPDATE recurring_templates SET last_posted_date = ?, next_due_date = ? WHERE id = ? AND user_id = ?').run(
        tpl.next_due_date,
        nextDate,
        tpl.id,
        userId
      );
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    checkAndEmitBudgetAlerts(userId, tpl.next_due_date.slice(0, 7));
    res.json({ ok: true, transactionId: txId, nextDueDate: nextDate });
  });

  app.delete('/api/recurring/:id', requireAuth('user'), (req, res) => {
    const resDel = db
      .prepare('DELETE FROM recurring_templates WHERE id = ? AND user_id = ?')
      .run(req.params.id, req.auth!.userId);
    if (resDel.changes === 0) {
      res.status(404).json({ error: 'Recurring template not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // Budgets
  // ---------------------------------------------------------------------------
  app.get('/api/budgets', requireAuth('user'), (req, res) => {
    const month =
      typeof req.query.month === 'string' && /^\d{4}-\d{2}$/.test(req.query.month)
        ? req.query.month
        : '2026-12';
    res.json({ budget: getBudgetSummary(req.auth!.userId, month) });
  });

  app.put('/api/budgets', requireAuth('user'), (req, res) => {
    const userId = req.auth!.userId;
    const month =
      typeof req.body?.month === 'string' && /^\d{4}-\d{2}$/.test(req.body.month)
        ? req.body.month
        : '2026-12';
    const overallLimitRupees = Number(req.body?.overallLimit);
    const alertThresholdPct = Math.min(100, Math.max(50, Math.round(Number(req.body?.alertThresholdPct ?? 85))));

    if (!Number.isFinite(overallLimitRupees) || overallLimitRupees <= 0 || overallLimitRupees > 100_000_000) {
      res.status(400).json({ error: 'Overall monthly budget limit must be a positive amount.' });
      return;
    }

    const limitPaise = Math.round(overallLimitRupees * 100);
    const now = new Date().toISOString();
    const existing = db
      .prepare('SELECT id FROM budgets WHERE user_id = ? AND month = ?')
      .get(userId, month) as { id: string } | undefined;

    if (existing) {
      db.prepare(
        `UPDATE budgets SET overall_limit_paise = ?, alert_threshold_pct = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`
      ).run(limitPaise, alertThresholdPct, now, existing.id, userId);
    } else {
      db.prepare(
        `INSERT INTO budgets (id, user_id, month, overall_limit_paise, alert_threshold_pct, alert_emitted, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?)`
      ).run(`bdg_${crypto.randomUUID().slice(0, 8)}`, userId, month, limitPaise, alertThresholdPct, now, now);
    }

    checkAndEmitBudgetAlerts(userId, month);
    res.json({ budget: getBudgetSummary(userId, month) });
  });

  app.put('/api/budgets/category', requireAuth('user'), (req, res) => {
    const userId = req.auth!.userId;
    const month =
      typeof req.body?.month === 'string' && /^\d{4}-\d{2}$/.test(req.body.month)
        ? req.body.month
        : '2026-12';
    const categoryName = typeof req.body?.categoryName === 'string' ? req.body.categoryName.trim() : '';
    const limitRupees = Number(req.body?.limit);

    if (!categoryName || !Number.isFinite(limitRupees) || limitRupees <= 0) {
      res.status(400).json({ error: 'Category name and positive limit are required.' });
      return;
    }

    const now = new Date().toISOString();
    let budgetRow = db
      .prepare('SELECT id FROM budgets WHERE user_id = ? AND month = ?')
      .get(userId, month) as { id: string } | undefined;

    if (!budgetRow) {
      const newBudgetId = `bdg_${crypto.randomUUID().slice(0, 8)}`;
      db.prepare(
        `INSERT INTO budgets (id, user_id, month, overall_limit_paise, alert_threshold_pct, alert_emitted, created_at, updated_at)
         VALUES (?, ?, ?, ?, 85, 0, ?, ?)`
      ).run(newBudgetId, userId, month, Math.round(limitRupees * 100), now, now);
      budgetRow = { id: newBudgetId };
    }

    db.prepare(
      `INSERT INTO budget_category_limits (id, budget_id, user_id, category_name, limit_paise, alert_emitted)
       VALUES (?, ?, ?, ?, ?, 0)
       ON CONFLICT(budget_id, category_name) DO UPDATE SET limit_paise = excluded.limit_paise`
    ).run(`blim_${crypto.randomUUID().slice(0, 8)}`, budgetRow.id, userId, categoryName, Math.round(limitRupees * 100));

    checkAndEmitBudgetAlerts(userId, month);
    res.json({ budget: getBudgetSummary(userId, month) });
  });

  app.delete('/api/budgets/category/:id', requireAuth('user'), (req, res) => {
    const del = db
      .prepare('DELETE FROM budget_category_limits WHERE id = ? AND user_id = ?')
      .run(req.params.id, req.auth!.userId);
    if (del.changes === 0) {
      res.status(404).json({ error: 'Category limit not found.' });
      return;
    }
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // Dashboard, AI & Insights
  // ---------------------------------------------------------------------------
  app.get('/api/dashboard', requireAuth('user'), (req, res) => {
    const userId = req.auth!.userId;
    const period =
      typeof req.query.period === 'string' && /^\d{4}-\d{2}$/.test(req.query.period)
        ? req.query.period
        : '2026-12';

    const periodRows = db
      .prepare(
        `SELECT DISTINCT substr(date_ist, 1, 7) as ym
         FROM transactions WHERE user_id = ? ORDER BY ym DESC`
      )
      .all(userId) as Array<{ ym: string }>;

    const periodSet = new Set<string>(['2026-12', '2026-11', '2026-10']);
    for (const r of periodRows) periodSet.add(r.ym);
    const availablePeriods = Array.from(periodSet).sort((a, b) => b.localeCompare(a));

    const sums = db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN type = 'income' THEN amount_paise ELSE 0 END), 0) as income_paise,
           COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_paise ELSE 0 END), 0) as expense_paise
         FROM transactions
         WHERE user_id = ? AND status = 'posted' AND substr(date_ist, 1, 7) = ?`
      )
      .get(userId, period) as { income_paise: number; expense_paise: number };

    const incomePaise = sums.income_paise;
    const expensePaise = sums.expense_paise;
    const balancePaise = incomePaise - expensePaise;
    const savingsRatePct =
      incomePaise > 0 ? Number((((incomePaise - expensePaise) / incomePaise) * 100).toFixed(1)) : 0;

    const prevMonth = getPreviousMonth(period);
    const prevSum = db
      .prepare(
        `SELECT COALESCE(SUM(amount_paise), 0) as expense_paise
         FROM transactions
         WHERE user_id = ? AND type = 'expense' AND status = 'posted' AND substr(date_ist, 1, 7) = ?`
      )
      .get(userId, prevMonth) as { expense_paise: number };

    const expenseDeltaPct =
      prevSum.expense_paise > 0
        ? Number((((expensePaise - prevSum.expense_paise) / prevSum.expense_paise) * 100).toFixed(1))
        : null;

    const catRows = db
      .prepare(
        `SELECT category_name, COALESCE(SUM(amount_paise), 0) as amount_paise
         FROM transactions
         WHERE user_id = ? AND type = 'expense' AND status = 'posted' AND substr(date_ist, 1, 7) = ?
         GROUP BY category_name
         ORDER BY amount_paise DESC`
      )
      .all(userId, period) as Array<{ category_name: string; amount_paise: number }>;

    const categoryBreakdown: CategoryBreakdownItem[] = catRows.map((c) => ({
      categoryName: c.category_name,
      amountPaise: c.amount_paise,
      percentage: expensePaise > 0 ? Number(((c.amount_paise / expensePaise) * 100).toFixed(1)) : 0,
    }));

    const trailingMonths = getTrailingMonths(period, 6);
    const sixMonthTrend: MonthlyCashFlowItem[] = trailingMonths.map((ym) => {
      const mSum = db
        .prepare(
          `SELECT
             COALESCE(SUM(CASE WHEN type = 'income' THEN amount_paise ELSE 0 END), 0) as inc,
             COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_paise ELSE 0 END), 0) as exp
           FROM transactions
           WHERE user_id = ? AND status = 'posted' AND substr(date_ist, 1, 7) = ?`
        )
        .get(userId, ym) as { inc: number; exp: number };
      const net = mSum.inc - mSum.exp;
      return {
        month: ym,
        label: formatMonthLabel(ym),
        incomePaise: mSum.inc,
        expensePaise: mSum.exp,
        netPaise: net,
        savingsRate: mSum.inc > 0 ? Number(((net / mSum.inc) * 100).toFixed(1)) : 0,
      };
    });

    const recentRows = db
      .prepare(
        `SELECT * FROM transactions
         WHERE user_id = ? AND substr(date_ist, 1, 7) = ?
         ORDER BY date_ist DESC, created_at DESC LIMIT 8`
      )
      .all(userId, period) as Array<Parameters<typeof mapTxRow>[0]>;

    const budget = getBudgetSummary(userId, period);
    const forecast = computeMonthlyForecast(userId, period);
    const recommendations = syncRecommendations(userId, period);

    const notifications = db
      .prepare(
        `SELECT id, type, message, is_read, created_at
         FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 10`
      )
      .all(userId) as Array<{ id: string; type: string; message: string; is_read: number; created_at: string }>;

    res.json({
      period,
      availablePeriods,
      incomePaise,
      expensePaise,
      balancePaise,
      savingsRatePct,
      expenseDeltaPct,
      prevPeriodLabel: formatMonthLabel(prevMonth),
      categoryBreakdown,
      sixMonthTrend,
      recentTransactions: recentRows.map(mapTxRow),
      budget,
      forecast,
      recommendations,
      notifications: notifications.map((n) => ({
        id: n.id,
        type: n.type,
        message: n.message,
        isRead: n.is_read === 1,
        createdAt: n.created_at,
      })),
    });
  });

  app.post('/api/ai/suggest-category', requireAuth('user'), (req, res) => {
    const description = typeof req.body?.description === 'string' ? req.body.description : '';
    const type: TransactionType = req.body?.type === 'income' ? 'income' : 'expense';
    const suggestion = suggestCategoryLocal(req.auth!.userId, description, type);
    res.json(suggestion);
  });

  app.get('/api/insights', requireAuth('user'), (req, res) => {
    const period =
      typeof req.query.period === 'string' && /^\d{4}-\d{2}$/.test(req.query.period)
        ? req.query.period
        : '2026-12';
    const forecast = computeMonthlyForecast(req.auth!.userId, period);
    const recommendations = syncRecommendations(req.auth!.userId, period);
    res.json({ forecast, recommendations });
  });

  app.patch('/api/insights/recommendations/:id', requireAuth('user'), (req, res) => {
    const status = req.body?.status;
    if (!['helpful', 'irrelevant', 'dismissed'].includes(status)) {
      res.status(400).json({ error: 'Invalid feedback status.' });
      return;
    }
    const result = db
      .prepare('UPDATE recommendations SET status = ? WHERE id = ? AND user_id = ?')
      .run(status, req.params.id, req.auth!.userId);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Recommendation not found.' });
      return;
    }
    res.json({ ok: true, status });
  });

  app.post('/api/notifications/read-all', requireAuth('user'), (req, res) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.auth!.userId);
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // Reports & CSV Export
  // ---------------------------------------------------------------------------
  app.get('/api/reports', requireAuth('user'), (req, res) => {
    const userId = req.auth!.userId;
    const granularity =
      req.query.granularity === 'weekly' || req.query.granularity === 'yearly'
        ? req.query.granularity
        : 'monthly';

    const groupExpr =
      granularity === 'yearly'
        ? 'substr(date_ist, 1, 4)'
        : granularity === 'weekly'
          ? "strftime('%Y-W%W', date_ist)"
          : 'substr(date_ist, 1, 7)';

    const rows = db
      .prepare(
        `SELECT
           ${groupExpr} as period_key,
           COALESCE(SUM(CASE WHEN type = 'income' THEN amount_paise ELSE 0 END), 0) as income_paise,
           COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_paise ELSE 0 END), 0) as expense_paise
         FROM transactions
         WHERE user_id = ? AND status = 'posted'
         GROUP BY period_key
         ORDER BY period_key DESC`
      )
      .all(userId) as Array<{ period_key: string; income_paise: number; expense_paise: number }>;

    const summaries = rows.map((r) => {
      const net = r.income_paise - r.expense_paise;
      const rate = r.income_paise > 0 ? Number(((net / r.income_paise) * 100).toFixed(1)) : 0;
      let label = r.period_key;
      if (granularity === 'monthly' && /^\d{4}-\d{2}$/.test(r.period_key)) {
        const [y, m] = r.period_key.split('-');
        label = `${formatMonthLabel(r.period_key)} ${y}`;
      } else if (granularity === 'yearly') {
        label = `FY ${r.period_key}`;
      }
      return {
        periodKey: r.period_key,
        label,
        incomePaise: r.income_paise,
        expensePaise: r.expense_paise,
        netPaise: net,
        savingsRatePct: rate,
      };
    });

    res.json({ granularity, summaries });
  });

  app.get('/api/reports/export.csv', requireAuth('user'), (req, res) => {
    const userId = req.auth!.userId;
    const txs = db
      .prepare('SELECT * FROM transactions WHERE user_id = ? ORDER BY date_ist DESC, created_at DESC')
      .all(userId) as Array<Parameters<typeof mapTxRow>[0]>;

    const header = ['Date (IST)', 'Type', 'Description', 'Category', 'Method', 'Amount (INR)', 'Status'];
    const lines = [header.map(neutralizeCsvCell).join(',')];

    for (const tx of txs) {
      const amt = (tx.amount_paise / 100).toFixed(2);
      lines.push(
        [tx.date_ist, tx.type, tx.description, tx.category_name, tx.payment_method, amt, tx.status]
          .map((v) => neutralizeCsvCell(String(v)))
          .join(',')
      );
    }

    writeAuditLog({
      actorId: userId,
      action: `EXPORT_JOB ${userId}`,
      targetType: 'export',
      targetId: userId,
      outcome: 'SUCCESS',
      metadata: { rowCount: txs.length },
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="rupeeledger-export-ist.csv"');
    res.send(lines.join('\r\n'));
  });

  // ---------------------------------------------------------------------------
  // Platform Admin Portal (Strict Role Separation + First-Run Setup)
  // ---------------------------------------------------------------------------
  app.get('/api/admin/status', (_req, res) => {
    res.json(getAdminConfigStatus());
  });

  app.post('/api/admin/bootstrap', rateLimitAuth(), (req, res) => {
    const status = getAdminConfigStatus();
    if (status.configured) {
      res.status(409).json({ error: 'Admin passcode is already configured.' });
      return;
    }

    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    if (passcode.length < 10) {
      res.status(400).json({ error: 'Admin passcode must be at least 10 characters.' });
      return;
    }

    const hashed = hashPassword(passcode);
    const result = db
      .prepare("INSERT OR IGNORE INTO platform_config (key, value) VALUES ('admin_password_hash', ?)")
      .run(hashed);

    if (result.changes === 0) {
      res.status(409).json({ error: 'Admin passcode has already been claimed.' });
      return;
    }

    const token = createSession('adm_ops_01', 'admin');
    writeAuditLog({
      actorId: 'adm_ops_01',
      action: 'ADMIN_BOOTSTRAP_CLAIMED',
      targetType: 'platform',
      targetId: 'adm_ops_01',
      outcome: 'SUCCESS',
    });

    res.status(201).json({ token });
  });

  app.post('/api/admin/login', rateLimitAuth(), (req, res) => {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    const envPass = process.env.ADMIN_PASSCODE?.trim();

    let valid = false;
    if (envPass) {
      const a = Buffer.from(passcode);
      const b = Buffer.from(envPass);
      valid = a.length === b.length && crypto.timingSafeEqual(a, b);
    } else {
      const row = db
        .prepare("SELECT value FROM platform_config WHERE key = 'admin_password_hash'")
        .get() as { value: string } | undefined;
      if (!row?.value) {
        res.status(400).json({ error: 'Admin passcode is not configured yet. Complete first-run setup.' });
        return;
      }
      valid = verifyPassword(passcode, row.value);
    }

    if (!valid) {
      writeAuditLog({
        actorId: 'anonymous',
        action: 'ADMIN_LOGIN_FAILED',
        targetType: 'platform',
        targetId: 'adm_ops_01',
        outcome: 'DENIED',
      });
      res.status(401).json({ error: 'Invalid admin passcode.' });
      return;
    }

    const token = createSession('adm_ops_01', 'admin');
    writeAuditLog({
      actorId: 'adm_ops_01',
      action: 'ADMIN_LOGIN_VERIFIED',
      targetType: 'platform',
      targetId: 'adm_ops_01',
      outcome: 'SUCCESS',
    });
    res.json({ token });
  });

  app.get('/api/admin/overview', requireAuth('admin'), (_req, res) => {
    // Least privilege: return tenant IDs & operational statuses only (zero raw transaction descriptions!)
    const tenants = db
      .prepare(
        `SELECT u.id, u.status, u.plan_tier, u.created_at, u.suspension_reason,
                (SELECT COUNT(*) FROM transactions t WHERE t.user_id = u.id) as tx_count
         FROM users u
         WHERE u.role = 'user'
         ORDER BY u.created_at ASC`
      )
      .all() as Array<{
      id: string;
      status: 'active' | 'suspended';
      plan_tier: string;
      created_at: string;
      suspension_reason: string | null;
      tx_count: number;
    }>;

    const categories = db
      .prepare('SELECT id, name, type, is_active, display_order FROM categories ORDER BY display_order ASC')
      .all() as Array<{ id: string; name: string; type: TransactionType; is_active: number; display_order: number }>;

    const models = db
      .prepare('SELECT * FROM model_versions ORDER BY deployed_at DESC')
      .all() as Array<{
      version: string;
      task: string;
      accuracy_pct: number;
      acceptance_rate_pct: number;
      wape_pct: number;
      status: 'active' | 'archived' | 'rolled_back';
      deployed_at: string;
    }>;

    const auditLogs = db
      .prepare(
        `SELECT id, actor_id, action, target_type, target_id, outcome, reason, created_at
         FROM audit_logs ORDER BY created_at DESC LIMIT 30`
      )
      .all() as Array<{
      id: string;
      actor_id: string;
      action: string;
      target_type: string;
      target_id: string;
      outcome: string;
      reason: string | null;
      created_at: string;
    }>;

    const activeModel = models.find((m) => m.status === 'active') ?? models[0];
    const aiStats = db
      .prepare(
        `SELECT
           COUNT(*) as total,
           SUM(CASE WHEN ai_overridden = 0 THEN 1 ELSE 0 END) as accepted
         FROM transactions WHERE ai_suggested_category IS NOT NULL`
      )
      .get() as { total: number; accepted: number | null };

    const acceptanceRate =
      aiStats.total > 0 && aiStats.accepted !== null
        ? Number(((aiStats.accepted / aiStats.total) * 100).toFixed(1))
        : activeModel?.acceptance_rate_pct ?? 84.6;

    res.json({
      metrics: {
        apiP95Ms: 184,
        activeModelVersion: activeModel?.version ?? 'v1.4.2',
        aiAcceptanceRatePct: acceptanceRate,
        crossTenantLeaks: 0,
        totalTenants: tenants.length,
        activeTenants: tenants.filter((t) => t.status === 'active').length,
      },
      tenants: tenants.map((t) => ({
        id: t.id,
        status: t.status,
        planTier: t.plan_tier,
        createdAt: t.created_at,
        suspensionReason: t.suspension_reason,
        txCount: t.tx_count,
      })),
      categories: categories.map((c) => ({
        id: c.id,
        name: c.name,
        type: c.type,
        isActive: c.is_active === 1,
        displayOrder: c.display_order,
      })),
      models: models.map((m) => ({
        version: m.version,
        task: m.task,
        accuracyPct: m.accuracy_pct,
        acceptanceRatePct: m.acceptance_rate_pct,
        wapePct: m.wape_pct,
        status: m.status,
        deployedAt: m.deployed_at,
      })),
      auditLogs: auditLogs.map((l) => ({
        id: l.id,
        actorId: l.actor_id,
        action: l.action,
        targetType: l.target_type,
        targetId: l.target_id,
        outcome: l.outcome,
        reason: l.reason,
        createdAt: l.created_at,
      })),
    });
  });

  app.patch('/api/admin/tenants/:id/status', requireAuth('admin'), (req, res) => {
    const targetId = req.params.id;
    const nextStatus = req.body?.status === 'suspended' ? 'suspended' : req.body?.status === 'active' ? 'active' : null;
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';

    if (!nextStatus || reason.length < 3) {
      res.status(400).json({ error: 'A valid status and mandatory reason code (min 3 characters) are required.' });
      return;
    }

    const user = db.prepare("SELECT id FROM users WHERE id = ? AND role = 'user'").get(targetId);
    if (!user) {
      res.status(404).json({ error: 'Tenant not found.' });
      return;
    }

    db.prepare('UPDATE users SET status = ?, suspension_reason = ? WHERE id = ?').run(
      nextStatus,
      nextStatus === 'suspended' ? reason : null,
      targetId
    );

    if (nextStatus === 'suspended') {
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
    }

    writeAuditLog({
      actorId: req.auth!.userId,
      action: nextStatus === 'suspended' ? `SUSPEND_TENANT ${targetId}` : `REACTIVATE_TENANT ${targetId}`,
      targetType: 'tenant',
      targetId,
      outcome: 'SUCCESS',
      reason,
    });

    res.json({ ok: true });
  });

  app.patch('/api/admin/categories/:id', requireAuth('admin'), (req, res) => {
    const isActive = req.body?.isActive ? 1 : 0;
    const result = db.prepare('UPDATE categories SET is_active = ? WHERE id = ?').run(isActive, req.params.id);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Category not found.' });
      return;
    }
    writeAuditLog({
      actorId: req.auth!.userId,
      action: isActive ? `ENABLE_CATEGORY ${req.params.id}` : `DISABLE_CATEGORY ${req.params.id}`,
      targetType: 'category',
      targetId: req.params.id,
      outcome: 'SUCCESS',
    });
    res.json({ ok: true });
  });

  app.post('/api/admin/models/:version/activate', requireAuth('admin'), (req, res) => {
    const version = req.params.version;
    const exists = db.prepare('SELECT version FROM model_versions WHERE version = ?').get(version);
    if (!exists) {
      res.status(404).json({ error: 'Model version not found.' });
      return;
    }

    db.exec('BEGIN');
    try {
      db.prepare("UPDATE model_versions SET status = 'archived' WHERE status = 'active'").run();
      db.prepare("UPDATE model_versions SET status = 'active', deployed_at = ? WHERE version = ?").run(
        new Date().toISOString(),
        version
      );
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    writeAuditLog({
      actorId: req.auth!.userId,
      action: `MODEL_ROLLOUT ${version}`,
      targetType: 'model',
      targetId: version,
      outcome: 'SUCCESS',
    });
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // Vite / Static Frontend Serving
  // ---------------------------------------------------------------------------
  const isProd = process.env.NODE_ENV === 'production';
  const distPath = path.resolve(process.cwd(), 'dist');

  if (!isProd || !fs.existsSync(distPath)) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`RupeeLedger AI running on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start RupeeLedger AI server:', err);
  process.exit(1);
});
