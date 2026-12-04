import { db } from '../db';
import { assertTenantId } from './mappers';

export const budgetRepository = {
  findByMonth(userId: string, month: string) {
    assertTenantId(userId);
    return db
      .prepare(
        `SELECT id, overall_limit_paise, alert_threshold_pct
         FROM budgets WHERE user_id = ? AND month = ?`
      )
      .get(userId, month) as
      | { id: string; overall_limit_paise: number; alert_threshold_pct: number }
      | undefined;
  },

  listAllForUser(userId: string) {
    assertTenantId(userId);
    return db.prepare('SELECT * FROM budgets WHERE user_id = ?').all(userId);
  },

  listCategoryLimits(userId: string, budgetId: string) {
    assertTenantId(userId);
    return db
      .prepare(
        `SELECT id, category_name, limit_paise
         FROM budget_category_limits
         WHERE budget_id = ? AND user_id = ?
         ORDER BY limit_paise DESC`
      )
      .all(budgetId, userId) as Array<{ id: string; category_name: string; limit_paise: number }>;
  },

  upsertOverallBudget(params: {
    newId: string;
    userId: string;
    month: string;
    limitPaise: number;
    alertThresholdPct: number;
    now: string;
  }): void {
    assertTenantId(params.userId);
    const existing = this.findByMonth(params.userId, params.month);
    if (existing) {
      db.prepare(
        `UPDATE budgets SET overall_limit_paise = ?, alert_threshold_pct = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`
      ).run(params.limitPaise, params.alertThresholdPct, params.now, existing.id, params.userId);
    } else {
      db.prepare(
        `INSERT INTO budgets (id, user_id, month, overall_limit_paise, alert_threshold_pct, alert_emitted, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 0, ?, ?)`
      ).run(
        params.newId,
        params.userId,
        params.month,
        params.limitPaise,
        params.alertThresholdPct,
        params.now,
        params.now
      );
    }
  },

  upsertCategoryLimit(params: {
    newBudgetId: string;
    newLimitId: string;
    userId: string;
    month: string;
    categoryName: string;
    limitPaise: number;
    now: string;
  }): void {
    assertTenantId(params.userId);
    let budgetRow = this.findByMonth(params.userId, params.month);
    if (!budgetRow) {
      db.prepare(
        `INSERT INTO budgets (id, user_id, month, overall_limit_paise, alert_threshold_pct, alert_emitted, created_at, updated_at)
         VALUES (?, ?, ?, ?, 85, 0, ?, ?)`
      ).run(params.newBudgetId, params.userId, params.month, params.limitPaise, params.now, params.now);
      budgetRow = { id: params.newBudgetId, overall_limit_paise: params.limitPaise, alert_threshold_pct: 85 };
    }

    db.prepare(
      `INSERT INTO budget_category_limits (id, budget_id, user_id, category_name, limit_paise, alert_emitted)
       VALUES (?, ?, ?, ?, ?, 0)
       ON CONFLICT(budget_id, category_name) DO UPDATE SET limit_paise = excluded.limit_paise`
    ).run(params.newLimitId, budgetRow.id, params.userId, params.categoryName, params.limitPaise);
  },

  deleteCategoryLimit(userId: string, limitId: string): boolean {
    assertTenantId(userId);
    const del = db
      .prepare('DELETE FROM budget_category_limits WHERE id = ? AND user_id = ?')
      .run(limitId, userId);
    return del.changes > 0;
  },
};

export const notificationRepository = {
  insertDeduplicated(params: {
    id: string;
    userId: string;
    type: string;
    message: string;
    dedupKey: string;
    createdAt: string;
  }): void {
    assertTenantId(params.userId);
    db.prepare(
      `INSERT OR IGNORE INTO notifications (id, user_id, type, message, dedup_key, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?)`
    ).run(params.id, params.userId, params.type, params.message, params.dedupKey, params.createdAt);
  },

  listRecent(userId: string, limit = 10) {
    assertTenantId(userId);
    return db
      .prepare(
        `SELECT id, type, message, is_read, created_at
         FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`
      )
      .all(userId, limit) as Array<{
      id: string;
      type: string;
      message: string;
      is_read: number;
      created_at: string;
    }>;
  },

  markAllRead(userId: string): void {
    assertTenantId(userId);
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(userId);
  },
};

export const recommendationRepository = {
  updateStatus(userId: string, id: string, status: 'helpful' | 'irrelevant' | 'dismissed'): boolean {
    assertTenantId(userId);
    const result = db
      .prepare('UPDATE recommendations SET status = ? WHERE id = ? AND user_id = ?')
      .run(status, id, userId);
    return result.changes > 0;
  },
};
