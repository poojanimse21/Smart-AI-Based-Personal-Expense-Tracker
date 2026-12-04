import { db } from '../db';
import type { TransactionType } from '../../src/types';

export const adminRepository = {
  listActiveCategories() {
    return db
      .prepare(
        'SELECT id, name, type, is_active, display_order FROM categories WHERE is_active = 1 ORDER BY display_order ASC'
      )
      .all() as Array<{
      id: string;
      name: string;
      type: TransactionType;
      is_active: number;
      display_order: number;
    }>;
  },

  findCategoryByName(name: string) {
    return db
      .prepare('SELECT id, name, type, is_active FROM categories WHERE name = ?')
      .get(name) as { id: string; name: string; type: TransactionType; is_active: number } | undefined;
  },

  getAdminPasswordHash(): string | undefined {
    const row = db
      .prepare("SELECT value FROM platform_config WHERE key = 'admin_password_hash'")
      .get() as { value: string } | undefined;
    return row?.value;
  },

  claimAdminPasswordHash(hashed: string): boolean {
    const result = db
      .prepare("INSERT OR IGNORE INTO platform_config (key, value) VALUES ('admin_password_hash', ?)")
      .run(hashed);
    return result.changes > 0;
  },

  getOverviewData() {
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
      .all() as Array<{
      id: string;
      name: string;
      type: TransactionType;
      is_active: number;
      display_order: number;
    }>;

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

    const aiStats = db
      .prepare(
        `SELECT
           COUNT(*) as total,
           SUM(CASE WHEN ai_overridden = 0 THEN 1 ELSE 0 END) as accepted
         FROM transactions WHERE ai_suggested_category IS NOT NULL`
      )
      .get() as { total: number; accepted: number | null };

    return { tenants, categories, models, auditLogs, aiStats };
  },

  findTenantById(targetId: string) {
    return db.prepare("SELECT id FROM users WHERE id = ? AND role = 'user'").get(targetId) as
      | { id: string }
      | undefined;
  },

  updateTenantStatus(targetId: string, nextStatus: 'active' | 'suspended', reason: string): void {
    db.exec('BEGIN');
    try {
      db.prepare('UPDATE users SET status = ?, suspension_reason = ? WHERE id = ?').run(
        nextStatus,
        nextStatus === 'suspended' ? reason : null,
        targetId
      );
      if (nextStatus === 'suspended') {
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  },

  updateCategoryActive(categoryId: string, isActive: number): boolean {
    const result = db
      .prepare('UPDATE categories SET is_active = ? WHERE id = ?')
      .run(isActive, categoryId);
    return result.changes > 0;
  },

  findModelVersion(version: string) {
    return db.prepare('SELECT version FROM model_versions WHERE version = ?').get(version) as
      | { version: string }
      | undefined;
  },

  getActiveModelVersion(): string {
    const row = db
      .prepare("SELECT version FROM model_versions WHERE status = 'active' ORDER BY deployed_at DESC LIMIT 1")
      .get() as { version: string } | undefined;
    return row?.version ?? 'v1.4.2';
  },

  activateModelVersion(version: string, deployedAt: string): void {
    db.exec('BEGIN');
    try {
      db.prepare("UPDATE model_versions SET status = 'archived' WHERE status = 'active'").run();
      db.prepare("UPDATE model_versions SET status = 'active', deployed_at = ? WHERE version = ?").run(
        deployedAt,
        version
      );
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  },
};
