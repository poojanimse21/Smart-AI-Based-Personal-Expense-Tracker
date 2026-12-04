import crypto from 'node:crypto';
import { hashPassword, hashToken, verifyPassword, writeAuditLog } from '../db';
import { createSession, revokeSession } from '../middleware/auth';
import { mapUserRow } from '../repositories/mappers';
import { userRepository } from '../repositories/userRepository';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../utils/errors';

export const authService = {
  register(input: { email: string; password: string; displayName: string }) {
    const existing = userRepository.findByEmail(input.email);
    if (existing) {
      throw new ConflictError('An account with this email already exists.');
    }

    const userId = `usr_${crypto.randomUUID().slice(0, 8)}`;
    const now = new Date().toISOString();
    const userRow = userRepository.createUser({
      id: userId,
      email: input.email,
      passwordHash: hashPassword(input.password),
      displayName: input.displayName,
      createdAt: now,
    });

    const token = createSession(userId, 'user');
    writeAuditLog({
      actorId: userId,
      action: 'SIGNUP_COMPLETED',
      targetType: 'user',
      targetId: userId,
      outcome: 'SUCCESS',
    });

    return { token, user: mapUserRow(userRow) };
  },

  login(input: { email: string; password: string }) {
    const userRow = userRepository.findByEmail(input.email, 'user');
    if (!userRow || !verifyPassword(input.password, userRow.password_hash)) {
      writeAuditLog({
        actorId: 'anonymous',
        action: 'LOGIN_FAILURE',
        targetType: 'user',
        targetId: 'redacted',
        outcome: 'DENIED',
      });
      throw new UnauthorizedError('Invalid email or password.');
    }

    if (userRow.status !== 'active') {
      throw new ForbiddenError('This account is currently suspended.');
    }

    const token = createSession(userRow.id, 'user');
    writeAuditLog({
      actorId: userRow.id,
      action: 'LOGIN_SUCCESS',
      targetType: 'user',
      targetId: userRow.id,
      outcome: 'SUCCESS',
    });

    return { token, user: mapUserRow(userRow) };
  },

  loginDemo() {
    const demoUser = userRepository.findActiveDemoUser();
    if (!demoUser) {
      throw new NotFoundError('Sample workspace is unavailable.');
    }
    const token = createSession(demoUser.id, 'user');
    return { token, user: mapUserRow(demoUser) };
  },

  requestPasswordReset(email: string) {
    const userRow = userRepository.findByEmail(email, 'user');
    if (userRow) {
      const rawReset = crypto.randomBytes(24).toString('hex');
      const now = new Date();
      const exp = new Date(now.getTime() + 15 * 60 * 1000);
      userRepository.insertResetToken({
        id: `rst_${crypto.randomUUID().slice(0, 8)}`,
        tokenHash: hashToken(rawReset),
        userId: userRow.id,
        expiresAt: exp.toISOString(),
        createdAt: now.toISOString(),
      });

      writeAuditLog({
        actorId: userRow.id,
        action: 'PASSWORD_RESET_REQUESTED',
        targetType: 'user',
        targetId: userRow.id,
        outcome: 'SUCCESS',
      });
    }

    // Generic response per FR-AUTH-02/03 (never leak account existence)
    return {
      ok: true,
      message:
        'If an account exists for that email, a single-use time-limited reset link has been sent.',
    };
  },

  confirmPasswordReset(input: { token: string; newPassword: string }) {
    const row = userRepository.findResetTokenByHash(hashToken(input.token));
    if (!row || row.used_at !== null || new Date(row.expires_at).getTime() <= Date.now()) {
      throw new BadRequestError('Reset token is invalid, expired, or has already been used.');
    }

    userRepository.completePasswordReset({
      tokenId: row.id,
      userId: row.user_id,
      newPasswordHash: hashPassword(input.newPassword),
      usedAt: new Date().toISOString(),
    });

    writeAuditLog({
      actorId: row.user_id,
      action: 'PASSWORD_RESET_COMPLETED',
      targetType: 'user',
      targetId: row.user_id,
      outcome: 'SUCCESS',
    });

    return { ok: true, message: 'Password updated. Please sign in with your new password.' };
  },

  logout(sessionId: string) {
    revokeSession(sessionId);
    return { ok: true };
  },

  getCurrentUser(userId: string) {
    const userRow = userRepository.findById(userId);
    if (!userRow) {
      throw new NotFoundError('Account not found.');
    }
    return { user: mapUserRow(userRow) };
  },
};
