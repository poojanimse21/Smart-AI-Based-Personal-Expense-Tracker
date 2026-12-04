import { db } from '../db';
import type { PaymentMethod, TransactionType } from '../../src/types';
import { assertTenantId, type TxDbRow } from './mappers';

export interface RecurringDbRow {
  id: string;
  user_id: string;
  type: TransactionType;
  amount_paise: number;
  description: string;
  category_name: string;
  payment_method: PaymentMethod;
  frequency: 'monthly' | 'weekly';
  next_due_date: string;
  last_posted_date: string | null;
  is_active: number;
}

export const transactionRepository = {
  findById(userId: string, txId: string): TxDbRow | undefined {
    assertTenantId(userId);
    return db
      .prepare('SELECT * FROM transactions WHERE id = ? AND user_id = ?')
      .get(txId, userId) as TxDbRow | undefined;
  },

  findByIdempotencyKey(userId: string, key: string): TxDbRow | undefined {
    assertTenantId(userId);
    return db
      .prepare('SELECT * FROM transactions WHERE user_id = ? AND idempotency_key = ?')
      .get(userId, key) as TxDbRow | undefined;
  },

  listFiltered(
    userId: string,
    filters: {
      type?: string;
      category?: string;
      month?: string;
      sort?: string;
    }
  ): TxDbRow[] {
    assertTenantId(userId);
    const where: string[] = ['user_id = ?'];
    const params: Array<string | number> = [userId];

    if (filters.type === 'expense' || filters.type === 'income') {
      where.push('type = ?');
      params.push(filters.type);
    }
    if (filters.category && filters.category !== 'all') {
      where.push('category_name = ?');
      params.push(filters.category);
    }
    if (filters.month && filters.month !== 'all' && /^\d{4}-\d{2}$/.test(filters.month)) {
      where.push('substr(date_ist, 1, 7) = ?');
      params.push(filters.month);
    }

    const orderSql =
      filters.sort === 'date_asc'
        ? 'date_ist ASC, created_at ASC'
        : filters.sort === 'amount_desc'
          ? 'amount_paise DESC, date_ist DESC'
          : filters.sort === 'amount_asc'
            ? 'amount_paise ASC, date_ist DESC'
            : 'date_ist DESC, created_at DESC';

    return db
      .prepare(`SELECT * FROM transactions WHERE ${where.join(' AND ')} ORDER BY ${orderSql}`)
      .all(...params) as unknown as TxDbRow[];
  },

  listAllForUser(userId: string): TxDbRow[] {
    assertTenantId(userId);
    return db
      .prepare('SELECT * FROM transactions WHERE user_id = ? ORDER BY date_ist DESC, created_at DESC')
      .all(userId) as unknown as TxDbRow[];
  },

  create(params: {
    id: string;
    userId: string;
    type: TransactionType;
    amountPaise: number;
    dateIst: string;
    description: string;
    categoryName: string;
    paymentMethod: PaymentMethod;
    aiSuggestedCategory: string | null;
    aiConfidence: number | null;
    aiModelVersion: string | null;
    aiOverridden: number;
    idempotencyKey: string | null;
    status: 'posted' | 'scheduled';
    now: string;
  }): TxDbRow {
    assertTenantId(params.userId);
    db.prepare(
      `INSERT INTO transactions (
        id, user_id, type, amount_paise, date_ist, description, category_name, payment_method,
        ai_suggested_category, ai_confidence, ai_model_version, ai_overridden, idempotency_key, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      params.id,
      params.userId,
      params.type,
      params.amountPaise,
      params.dateIst,
      params.description,
      params.categoryName,
      params.paymentMethod,
      params.aiSuggestedCategory,
      params.aiConfidence,
      params.aiModelVersion,
      params.aiOverridden,
      params.idempotencyKey,
      params.status,
      params.now,
      params.now
    );

    return this.findById(params.userId, params.id)!;
  },

  update(
    userId: string,
    txId: string,
    params: {
      type: TransactionType;
      amountPaise: number;
      dateIst: string;
      description: string;
      categoryName: string;
      paymentMethod: PaymentMethod;
      aiOverridden: number;
      status: 'posted' | 'scheduled';
      updatedAt: string;
    }
  ): TxDbRow {
    assertTenantId(userId);
    db.prepare(
      `UPDATE transactions
       SET type = ?, amount_paise = ?, date_ist = ?, description = ?, category_name = ?, payment_method = ?,
           ai_overridden = ?, status = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`
    ).run(
      params.type,
      params.amountPaise,
      params.dateIst,
      params.description,
      params.categoryName,
      params.paymentMethod,
      params.aiOverridden,
      params.status,
      params.updatedAt,
      txId,
      userId
    );
    return this.findById(userId, txId)!;
  },

  deleteById(userId: string, txId: string): boolean {
    assertTenantId(userId);
    const result = db
      .prepare('DELETE FROM transactions WHERE id = ? AND user_id = ?')
      .run(txId, userId);
    return result.changes > 0;
  },

  getDistinctMonths(userId: string): string[] {
    assertTenantId(userId);
    const rows = db
      .prepare(
        `SELECT DISTINCT substr(date_ist, 1, 7) as ym
         FROM transactions WHERE user_id = ? ORDER BY ym DESC`
      )
      .all(userId) as Array<{ ym: string }>;
    return rows.map((r) => r.ym);
  },

  getPostedMonthTotals(userId: string, month: string): { income_paise: number; expense_paise: number } {
    assertTenantId(userId);
    return db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN type = 'income' THEN amount_paise ELSE 0 END), 0) as income_paise,
           COALESCE(SUM(CASE WHEN type = 'expense' THEN amount_paise ELSE 0 END), 0) as expense_paise
         FROM transactions
         WHERE user_id = ? AND status = 'posted' AND substr(date_ist, 1, 7) = ?`
      )
      .get(userId, month) as { income_paise: number; expense_paise: number };
  },

  getPostedCategoryExpenses(
    userId: string,
    month: string
  ): Array<{ category_name: string; amount_paise: number }> {
    assertTenantId(userId);
    return db
      .prepare(
        `SELECT category_name, COALESCE(SUM(amount_paise), 0) as amount_paise
         FROM transactions
         WHERE user_id = ? AND type = 'expense' AND status = 'posted' AND substr(date_ist, 1, 7) = ?
         GROUP BY category_name
         ORDER BY amount_paise DESC`
      )
      .all(userId, month) as Array<{ category_name: string; amount_paise: number }>;
  },

  listRecentByMonth(userId: string, month: string, limit = 8): TxDbRow[] {
    assertTenantId(userId);
    return db
      .prepare(
        `SELECT * FROM transactions
         WHERE user_id = ? AND substr(date_ist, 1, 7) = ?
         ORDER BY date_ist DESC, created_at DESC LIMIT ?`
      )
      .all(userId, month, limit) as unknown as TxDbRow[];
  },

  getPostedSummariesByGranularity(
    userId: string,
    granularity: 'daily' | 'weekly' | 'monthly' | 'yearly'
  ): Array<{ period_key: string; income_paise: number; expense_paise: number }> {
    assertTenantId(userId);
    const groupExpr =
      granularity === 'yearly'
        ? 'substr(date_ist, 1, 4)'
        : granularity === 'weekly'
          ? "strftime('%Y-W%W', date_ist)"
          : granularity === 'daily'
            ? 'date_ist'
            : 'substr(date_ist, 1, 7)';

    return db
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
  },
};

export const recurringRepository = {
  listActive(userId: string): RecurringDbRow[] {
    assertTenantId(userId);
    return db
      .prepare('SELECT * FROM recurring_templates WHERE user_id = ? AND is_active = 1 ORDER BY next_due_date ASC')
      .all(userId) as unknown as RecurringDbRow[];
  },

  findActiveById(userId: string, id: string): RecurringDbRow | undefined {
    assertTenantId(userId);
    return db
      .prepare('SELECT * FROM recurring_templates WHERE id = ? AND user_id = ? AND is_active = 1')
      .get(id, userId) as RecurringDbRow | undefined;
  },

  create(params: {
    id: string;
    userId: string;
    type: TransactionType;
    amountPaise: number;
    description: string;
    categoryName: string;
    paymentMethod: PaymentMethod;
    frequency: 'monthly' | 'weekly';
    nextDueDate: string;
    createdAt: string;
  }): void {
    assertTenantId(params.userId);
    db.prepare(
      `INSERT INTO recurring_templates (id, user_id, type, amount_paise, description, category_name, payment_method, frequency, next_due_date, is_active, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)`
    ).run(
      params.id,
      params.userId,
      params.type,
      params.amountPaise,
      params.description,
      params.categoryName,
      params.paymentMethod,
      params.frequency,
      params.nextDueDate,
      params.createdAt
    );
  },

  postDueEntry(params: {
    userId: string;
    template: RecurringDbRow;
    txId: string;
    nextDueDate: string;
    modelVersion: string;
    now: string;
  }): void {
    assertTenantId(params.userId);
    db.exec('BEGIN');
    try {
      db.prepare(
        `INSERT INTO transactions (
          id, user_id, type, amount_paise, date_ist, description, category_name, payment_method,
          ai_model_version, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'posted', ?, ?)`
      ).run(
        params.txId,
        params.userId,
        params.template.type,
        params.template.amount_paise,
        params.template.next_due_date,
        params.template.description,
        params.template.category_name,
        params.template.payment_method,
        params.modelVersion,
        params.now,
        params.now
      );

      db.prepare(
        'UPDATE recurring_templates SET last_posted_date = ?, next_due_date = ? WHERE id = ? AND user_id = ?'
      ).run(params.template.next_due_date, params.nextDueDate, params.template.id, params.userId);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  },

  deleteById(userId: string, id: string): boolean {
    assertTenantId(userId);
    const resDel = db
      .prepare('DELETE FROM recurring_templates WHERE id = ? AND user_id = ?')
      .run(id, userId);
    return resDel.changes > 0;
  },
};
