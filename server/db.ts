import crypto from 'node:crypto';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const DB_PATH = process.env.DB_PATH?.trim() || path.resolve(process.cwd(), 'rupeeledger.db');

export const db = new DatabaseSync(DB_PATH);

// Enable WAL (for file-backed DBs) and foreign key enforcement
if (DB_PATH !== ':memory:') {
  db.exec('PRAGMA journal_mode = WAL;');
}
db.exec('PRAGMA foreign_keys = ON;');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      display_name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      status TEXT NOT NULL DEFAULT 'active',
      suspension_reason TEXT,
      plan_tier TEXT NOT NULL DEFAULT 'FREE_TIER',
      currency TEXT NOT NULL DEFAULT 'INR',
      timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
      is_demo INTEGER NOT NULL DEFAULT 0,
      notif_budget_alerts INTEGER NOT NULL DEFAULT 1,
      notif_weekly_summary INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      token_hash TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions (user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions (expires_at);

    CREATE TABLE IF NOT EXISTS password_reset_tokens (
      id TEXT PRIMARY KEY,
      token_hash TEXT NOT NULL UNIQUE,
      user_id TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL UNIQUE,
      type TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      display_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      amount_paise INTEGER NOT NULL,
      date_ist TEXT NOT NULL,
      description TEXT NOT NULL,
      category_name TEXT NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'UPI',
      ai_suggested_category TEXT,
      ai_confidence REAL,
      ai_model_version TEXT,
      ai_overridden INTEGER NOT NULL DEFAULT 0,
      idempotency_key TEXT,
      status TEXT NOT NULL DEFAULT 'posted',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_tx_user_date_cat
      ON transactions (user_id, date_ist, category_name);

    CREATE UNIQUE INDEX IF NOT EXISTS idx_tx_user_idempotency
      ON transactions (user_id, idempotency_key)
      WHERE idempotency_key IS NOT NULL;

    CREATE TABLE IF NOT EXISTS recurring_templates (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      amount_paise INTEGER NOT NULL,
      description TEXT NOT NULL,
      category_name TEXT NOT NULL,
      payment_method TEXT NOT NULL DEFAULT 'UPI',
      frequency TEXT NOT NULL DEFAULT 'monthly',
      next_due_date TEXT NOT NULL,
      last_posted_date TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS budgets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      month TEXT NOT NULL,
      overall_limit_paise INTEGER NOT NULL,
      alert_threshold_pct INTEGER NOT NULL DEFAULT 85,
      alert_emitted INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE (user_id, month),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS budget_category_limits (
      id TEXT PRIMARY KEY,
      budget_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      category_name TEXT NOT NULL,
      limit_paise INTEGER NOT NULL,
      alert_emitted INTEGER NOT NULL DEFAULT 0,
      UNIQUE (budget_id, category_name),
      FOREIGN KEY (budget_id) REFERENCES budgets(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS recommendations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      period TEXT NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      explanation TEXT NOT NULL,
      confidence_pct INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      model_version TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (user_id, period, title),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      type TEXT NOT NULL,
      message TEXT NOT NULL,
      dedup_key TEXT,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      UNIQUE (user_id, dedup_key),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS model_versions (
      version TEXT PRIMARY KEY,
      task TEXT NOT NULL,
      accuracy_pct REAL NOT NULL,
      acceptance_rate_pct REAL NOT NULL,
      wape_pct REAL NOT NULL,
      status TEXT NOT NULL,
      deployed_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      outcome TEXT NOT NULL,
      reason TEXT,
      metadata_json TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS platform_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
}

export function writeAuditLog(params: {
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  outcome: string;
  reason?: string | null;
  metadata?: Record<string, string | number | boolean>;
}): void {
  const stmt = db.prepare(`
    INSERT INTO audit_logs (id, actor_id, action, target_type, target_id, outcome, reason, metadata_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run(
    `log_${crypto.randomUUID().slice(0, 8)}`,
    params.actorId,
    params.action,
    params.targetType,
    params.targetId,
    params.outcome,
    params.reason ?? null,
    params.metadata ? JSON.stringify(params.metadata) : null,
    new Date().toISOString()
  );
}

export function seedInitialData(): void {
  const existingCat = db.prepare('SELECT COUNT(*) as cnt FROM categories').get() as { cnt: number };
  if (existingCat.cnt === 0) {
    const insertCat = db.prepare(
      'INSERT INTO categories (id, name, type, is_active, display_order) VALUES (?, ?, ?, 1, ?)'
    );
    const categories: Array<[string, string, string, number]> = [
      ['cat_rent', 'Rent & Utilities', 'expense', 1],
      ['cat_groceries', 'Groceries', 'expense', 2],
      ['cat_dining', 'Dining & Delivery', 'expense', 3],
      ['cat_transport', 'Transport & Metro', 'expense', 4],
      ['cat_subs', 'Subscriptions & Misc', 'expense', 5],
      ['cat_health', 'Healthcare & Medical', 'expense', 6],
      ['cat_shopping', 'Shopping & Personal', 'expense', 7],
      ['cat_salary', 'Salary', 'income', 8],
      ['cat_freelance', 'Freelance & Credits', 'income', 9],
    ];
    for (const c of categories) insertCat.run(...c);
  }

  const existingModels = db.prepare('SELECT COUNT(*) as cnt FROM model_versions').get() as { cnt: number };
  if (existingModels.cnt === 0) {
    const insertModel = db.prepare(`
      INSERT INTO model_versions (version, task, accuracy_pct, acceptance_rate_pct, wape_pct, status, deployed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insertModel.run('v1.4.2', 'Hybrid Rule + NB Categorizer & WAPE Forecaster', 92.4, 84.6, 11.8, 'active', '2026-12-01T17:44:02Z');
    insertModel.run('v1.3.9', 'Baseline Keyword + Moving Average', 87.1, 79.2, 16.4, 'archived', '2026-10-15T10:00:00Z');
  }

  const existingUsers = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  if (existingUsers.cnt === 0) {
    const now = '2026-07-01T09:00:00Z';
    // Demo user password is randomly generated per install and never exposed; demo login uses explicit /api/auth/demo for is_demo=1 non-admin account
    const demoPlaceholderHash = hashPassword(crypto.randomBytes(24).toString('hex'));
    const insertUser = db.prepare(`
      INSERT INTO users (id, email, password_hash, display_name, role, status, suspension_reason, plan_tier, currency, timezone, is_demo, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 'FREE_TIER', 'INR', 'Asia/Kolkata', ?, ?)
    `);

    insertUser.run('usr_9041_pune', 'riya.deshmukh@example.in', demoPlaceholderHash, 'Riya Deshmukh', 'user', 'active', null, 1, now);
    insertUser.run('usr_3318_blr', 'arjun.mehta@example.in', demoPlaceholderHash, 'Arjun Mehta', 'user', 'suspended', 'Automated velocity review pending', 0, '2026-08-12T11:30:00Z');
    insertUser.run('adm_ops_01', 'ops.admin@rupeeledger.internal', demoPlaceholderHash, 'Platform Operator', 'admin', 'active', null, 0, now);

    // Seed Riya's Jul-Dec 2026 reconciled transactions
    const insertTx = db.prepare(`
      INSERT INTO transactions (
        id, user_id, type, amount_paise, date_ist, description, category_name, payment_method,
        ai_suggested_category, ai_confidence, ai_model_version, ai_overridden, status, created_at, updated_at
      ) VALUES (?, 'usr_9041_pune', ?, ?, ?, ?, ?, ?, ?, ?, 'v1.4.2', 0, 'posted', ?, ?)
    `);

    const txs: Array<[string, string, number, string, string, string, string, string | null, number | null]> = [
      // Dec 2026: Income = 72000, Expenses = 43550 (Rent 18500, Groceries 7840, Dining 6420, Transport 4290, Subs 6500)
      ['tx_dec_01', 'expense', 184000, '2026-12-02', 'BigBasket weekly groceries', 'Groceries', 'UPI', 'Groceries', 0.94],
      ['tx_dec_02', 'expense', 34500, '2026-12-02', 'Swiggy — Lunch Bowl', 'Dining & Delivery', 'UPI', 'Dining & Delivery', 0.96],
      ['tx_dec_03', 'expense', 64900, '2026-12-02', 'StreamMax Plus Monthly Renewal', 'Subscriptions & Misc', 'UPI', 'Subscriptions & Misc', 0.89],
      ['tx_dec_04', 'expense', 60000, '2026-12-01', 'Pune Metro Card Recharge', 'Transport & Metro', 'Debit Card', 'Transport & Metro', 0.91],
      ['tx_dec_05', 'expense', 1650000, '2026-12-01', 'Rent — Kothrud 1BHK', 'Rent & Utilities', 'NEFT', 'Rent & Utilities', 0.95],
      ['tx_dec_06', 'income', 7200000, '2026-12-01', 'Monthly salary credit', 'Salary', 'IMPS', 'Salary', 0.98],
      ['tx_dec_07', 'expense', 200000, '2026-12-01', 'MSEDCL Electricity & Airtel Fiber', 'Rent & Utilities', 'UPI', 'Rent & Utilities', 0.93],
      ['tx_dec_08', 'expense', 420000, '2026-12-01', 'DMart Monthly Staples', 'Groceries', 'Debit Card', 'Groceries', 0.94],
      ['tx_dec_09', 'expense', 180000, '2026-12-01', 'Blinkit Fresh Produce & Dairy', 'Groceries', 'UPI', 'Groceries', 0.94],
      ['tx_dec_10', 'expense', 247500, '2026-12-01', 'Zomato Weekend Family Order', 'Dining & Delivery', 'UPI', 'Dining & Delivery', 0.96],
      ['tx_dec_11', 'expense', 360000, '2026-12-01', 'Third Wave Coffee & Dining', 'Dining & Delivery', 'UPI', 'Dining & Delivery', 0.92],
      ['tx_dec_12', 'expense', 189000, '2026-12-01', 'Uber & Auto Commute Pass', 'Transport & Metro', 'UPI', 'Transport & Metro', 0.91],
      ['tx_dec_13', 'expense', 180000, '2026-12-01', 'HPCL Petrol Refill', 'Transport & Metro', 'Credit Card', 'Transport & Metro', 0.90],
      ['tx_dec_14', 'expense', 585100, '2026-12-01', 'Annual Fitness & Cloud Backup', 'Subscriptions & Misc', 'UPI', 'Subscriptions & Misc', 0.88],
      ['tx_dec_15', 'expense', 64900, '2026-11-24', 'StreamMax Plus Renewal', 'Subscriptions & Misc', 'Credit Card', 'Subscriptions & Misc', 0.89],

      // Nov 2026: Income = 72000, Expenses = 45460 (including tx_dec_15 = 649, so remaining Nov = 44811)
      ['tx_nov_01', 'income', 7200000, '2026-11-01', 'Monthly salary credit', 'Salary', 'IMPS', 'Salary', 0.98],
      ['tx_nov_02', 'expense', 1850000, '2026-11-02', 'Rent — Kothrud 1BHK & Utilities', 'Rent & Utilities', 'NEFT', 'Rent & Utilities', 0.95],
      ['tx_nov_03', 'expense', 845000, '2026-11-08', 'BigBasket & DMart Groceries', 'Groceries', 'UPI', 'Groceries', 0.94],
      ['tx_nov_04', 'expense', 544000, '2026-11-14', 'Swiggy & Zomato Monthly Orders', 'Dining & Delivery', 'UPI', 'Dining & Delivery', 0.96],
      ['tx_nov_05', 'expense', 462100, '2026-11-18', 'Pune Metro & Uber Rides', 'Transport & Metro', 'UPI', 'Transport & Metro', 0.91],
      ['tx_nov_06', 'expense', 780000, '2026-11-22', 'Phone Recharge & Diwali Gifts', 'Subscriptions & Misc', 'UPI', 'Subscriptions & Misc', 0.84],

      // Oct 2026: Income = 72000, Expenses = 49120
      ['tx_oct_01', 'income', 7200000, '2026-10-01', 'Monthly salary credit', 'Salary', 'IMPS', 'Salary', 0.98],
      ['tx_oct_02', 'expense', 1850000, '2026-10-02', 'Rent — Kothrud 1BHK & Utilities', 'Rent & Utilities', 'NEFT', 'Rent & Utilities', 0.95],
      ['tx_oct_03', 'expense', 892000, '2026-10-10', 'BigBasket Festive Groceries', 'Groceries', 'UPI', 'Groceries', 0.94],
      ['tx_oct_04', 'expense', 610000, '2026-10-16', 'Dining Out & Zomato', 'Dining & Delivery', 'UPI', 'Dining & Delivery', 0.95],
      ['tx_oct_05', 'expense', 480000, '2026-10-21', 'Intercity Cab & Metro Pass', 'Transport & Metro', 'Debit Card', 'Transport & Metro', 0.91],
      ['tx_oct_06', 'expense', 1080000, '2026-10-26', 'Festive Apparel & Misc', 'Subscriptions & Misc', 'Credit Card', 'Subscriptions & Misc', 0.81],

      // Sep 2026: Income = 70000, Expenses = 41200
      ['tx_sep_01', 'income', 7000000, '2026-09-01', 'Monthly salary credit', 'Salary', 'IMPS', 'Salary', 0.98],
      ['tx_sep_02', 'expense', 1850000, '2026-09-02', 'Rent & MSEDCL Power Bill', 'Rent & Utilities', 'NEFT', 'Rent & Utilities', 0.94],
      ['tx_sep_03', 'expense', 790000, '2026-09-11', 'Blinkit & DMart Groceries', 'Groceries', 'UPI', 'Groceries', 0.94],
      ['tx_sep_04', 'expense', 510000, '2026-09-18', 'Swiggy & Cafe Orders', 'Dining & Delivery', 'UPI', 'Dining & Delivery', 0.95],
      ['tx_sep_05', 'expense', 420000, '2026-09-23', 'Metro & Petrol Refill', 'Transport & Metro', 'UPI', 'Transport & Metro', 0.90],
      ['tx_sep_06', 'expense', 550000, '2026-09-28', 'OTT & Broadband Renewals', 'Subscriptions & Misc', 'UPI', 'Subscriptions & Misc', 0.87],

      // Aug 2026: Income = 68000, Expenses = 46100
      ['tx_aug_01', 'income', 6800000, '2026-08-01', 'Monthly salary credit', 'Salary', 'IMPS', 'Salary', 0.98],
      ['tx_aug_02', 'expense', 1850000, '2026-08-02', 'Rent — Kothrud 1BHK', 'Rent & Utilities', 'NEFT', 'Rent & Utilities', 0.95],
      ['tx_aug_03', 'expense', 840000, '2026-08-12', 'Monthly Household Groceries', 'Groceries', 'UPI', 'Groceries', 0.93],
      ['tx_aug_04', 'expense', 580000, '2026-08-19', 'Zomato & Team Lunch', 'Dining & Delivery', 'UPI', 'Dining & Delivery', 0.94],
      ['tx_aug_05', 'expense', 490000, '2026-08-24', 'Uber Commute & Metro', 'Transport & Metro', 'UPI', 'Transport & Metro', 0.91],
      ['tx_aug_06', 'expense', 850000, '2026-08-29', 'Annual Insurance & Misc', 'Subscriptions & Misc', 'Credit Card', 'Subscriptions & Misc', 0.85],

      // Jul 2026: Income = 68000, Expenses = 44000
      ['tx_jul_01', 'income', 6800000, '2026-07-01', 'Monthly salary credit', 'Salary', 'IMPS', 'Salary', 0.98],
      ['tx_jul_02', 'expense', 1850000, '2026-07-02', 'Rent & Utilities', 'Rent & Utilities', 'NEFT', 'Rent & Utilities', 0.95],
      ['tx_jul_03', 'expense', 810000, '2026-07-10', 'BigBasket Groceries', 'Groceries', 'UPI', 'Groceries', 0.94],
      ['tx_jul_04', 'expense', 520000, '2026-07-16', 'Swiggy Orders', 'Dining & Delivery', 'UPI', 'Dining & Delivery', 0.96],
      ['tx_jul_05', 'expense', 440000, '2026-07-22', 'Pune Metro & Auto', 'Transport & Metro', 'UPI', 'Transport & Metro', 0.91],
      ['tx_jul_06', 'expense', 780000, '2026-07-27', 'Subscriptions & Misc', 'Subscriptions & Misc', 'UPI', 'Subscriptions & Misc', 0.86],
    ];

    for (const tx of txs) {
      insertTx.run(tx[0], tx[1], tx[2], tx[3], tx[4], tx[5], tx[6], tx[7], tx[8], `${tx[3]}T10:00:00Z`, `${tx[3]}T10:00:00Z`);
    }

    // Seed Dec 2026 Budget
    db.prepare(`
      INSERT INTO budgets (id, user_id, month, overall_limit_paise, alert_threshold_pct, alert_emitted, created_at, updated_at)
      VALUES ('bdg_dec_2026', 'usr_9041_pune', '2026-12', 5000000, 85, 1, '2026-12-01T08:00:00Z', '2026-12-02T12:00:00Z')
    `).run();

    const insertCatLimit = db.prepare(`
      INSERT INTO budget_category_limits (id, budget_id, user_id, category_name, limit_paise, alert_emitted)
      VALUES (?, 'bdg_dec_2026', 'usr_9041_pune', ?, ?, ?)
    `);
    insertCatLimit.run('blim_dining', 'Dining & Delivery', 600000, 1);
    insertCatLimit.run('blim_groceries', 'Groceries', 900000, 1);
    insertCatLimit.run('blim_transport', 'Transport & Metro', 550000, 0);
    insertCatLimit.run('blim_rent', 'Rent & Utilities', 1900000, 1);

    // Seed Recurring Templates
    const insertRec = db.prepare(`
      INSERT INTO recurring_templates (id, user_id, type, amount_paise, description, category_name, payment_method, frequency, next_due_date, last_posted_date, is_active, created_at)
      VALUES (?, 'usr_9041_pune', ?, ?, ?, ?, ?, ?, ?, ?, 1, '2026-11-01T08:00:00Z')
    `);
    insertRec.run('rec_rent', 'expense', 1650000, 'Rent — Kothrud 1BHK', 'Rent & Utilities', 'NEFT', 'monthly', '2027-01-01', '2026-12-01');
    insertRec.run('rec_fiber', 'expense', 99900, 'Airtel Xstream Fiber Plan', 'Rent & Utilities', 'UPI', 'monthly', '2026-12-05', '2026-11-05');

    // Seed initial notification (no raw amounts in payload per architecture blueprint)
    db.prepare(`
      INSERT INTO notifications (id, user_id, type, message, dedup_key, is_read, created_at)
      VALUES ('ntf_dec_85', 'usr_9041_pune', 'budget_threshold', 'Overall monthly spending has crossed 85% of your configured Dec 2026 limit.', 'bdg:2026-12:85', 0, '2026-12-02T14:15:00Z')
    `).run();

    // Seed initial redacted Audit Logs
    writeAuditLog({
      actorId: 'adm_ops_01',
      action: 'MODEL_ROLLOUT v1.4.2',
      targetType: 'model',
      targetId: 'v1.4.2',
      outcome: 'SUCCESS',
    });
    writeAuditLog({
      actorId: 'usr_9041_pune',
      action: 'EXPORT_JOB usr_9041_pune',
      targetType: 'export',
      targetId: 'usr_9041_pune',
      outcome: 'SUCCESS',
    });
  }
}
