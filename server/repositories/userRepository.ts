import { db } from '../db';
import { assertTenantId, type UserDbRow } from './mappers';

export const userRepository = {
  findByEmail(email: string, role?: 'user' | 'admin'): UserDbRow | undefined {
    if (role) {
      return db
        .prepare('SELECT * FROM users WHERE email = ? AND role = ?')
        .get(email, role) as UserDbRow | undefined;
    }
    return db.prepare('SELECT * FROM users WHERE email = ?').get(email) as UserDbRow | undefined;
  },

  findById(userId: string): UserDbRow | undefined {
    assertTenantId(userId);
    return db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserDbRow | undefined;
  },

  findActiveDemoUser(): UserDbRow | undefined {
    return db
      .prepare("SELECT * FROM users WHERE is_demo = 1 AND role = 'user' AND status = 'active' LIMIT 1")
      .get() as UserDbRow | undefined;
  },

  createUser(params: {
    id: string;
    email: string;
    passwordHash: string;
    displayName: string;
    createdAt: string;
  }): UserDbRow {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, display_name, role, status, plan_tier, currency, timezone, is_demo, created_at)
       VALUES (?, ?, ?, ?, 'user', 'active', 'FREE_TIER', 'INR', 'Asia/Kolkata', 0, ?)`
    ).run(params.id, params.email, params.passwordHash, params.displayName, params.createdAt);

    return this.findById(params.id)!;
  },

  updateProfile(
    userId: string,
    params: {
      displayName: string;
      notifBudgetAlerts: number;
      notifWeeklySummary: number;
    }
  ): UserDbRow {
    assertTenantId(userId);
    db.prepare(
      `UPDATE users SET display_name = ?, notif_budget_alerts = ?, notif_weekly_summary = ? WHERE id = ?`
    ).run(params.displayName, params.notifBudgetAlerts, params.notifWeeklySummary, userId);
    return this.findById(userId)!;
  },

  insertResetToken(params: {
    id: string;
    tokenHash: string;
    userId: string;
    expiresAt: string;
    createdAt: string;
  }): void {
    assertTenantId(params.userId);
    db.prepare(
      `INSERT INTO password_reset_tokens (id, token_hash, user_id, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?)`
    ).run(params.id, params.tokenHash, params.userId, params.expiresAt, params.createdAt);
  },

  findResetTokenByHash(tokenHash: string) {
    return db
      .prepare('SELECT id, user_id, expires_at, used_at FROM password_reset_tokens WHERE token_hash = ?')
      .get(tokenHash) as
      | { id: string; user_id: string; expires_at: string; used_at: string | null }
      | undefined;
  },

  completePasswordReset(params: {
    tokenId: string;
    userId: string;
    newPasswordHash: string;
    usedAt: string;
  }): void {
    assertTenantId(params.userId);
    db.exec('BEGIN');
    try {
      db.prepare('UPDATE password_reset_tokens SET used_at = ? WHERE id = ?').run(
        params.usedAt,
        params.tokenId
      );
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
        params.newPasswordHash,
        params.userId
      );
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(params.userId);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  },

  purgeAccount(userId: string): void {
    assertTenantId(userId);
    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM users WHERE id = ?').run(userId);
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  },
};
