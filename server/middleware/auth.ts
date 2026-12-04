import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db, hashToken } from '../db';
import { ForbiddenError, UnauthorizedError } from '../utils/errors';

export interface AuthContext {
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

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function createSession(userId: string, role: 'user' | 'admin'): string {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const sessionId = `sess_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_TTL_MS);

  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now.toISOString());
  db.prepare(
    `INSERT INTO sessions (id, token_hash, user_id, role, expires_at, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(sessionId, tokenHash, userId, role, expires.toISOString(), now.toISOString());

  return rawToken;
}

export function revokeSession(sessionId: string): void {
  db.prepare('DELETE FROM sessions WHERE id = ?').run(sessionId);
}

export function requireAuth(requiredRole?: 'user' | 'admin') {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      next(new UnauthorizedError('Authentication required.'));
      return;
    }
    const rawToken = header.slice(7).trim();
    if (!rawToken) {
      next(new UnauthorizedError('Authentication required.'));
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

    if (!row) {
      next(new UnauthorizedError('Session expired or invalid.'));
      return;
    }

    if (new Date(row.expires_at).getTime() <= Date.now()) {
      db.prepare('DELETE FROM sessions WHERE id = ?').run(row.session_id);
      next(new UnauthorizedError('Session expired or invalid.'));
      return;
    }

    if (row.status !== 'active') {
      next(new ForbiddenError('Account is suspended. Contact platform support.'));
      return;
    }

    if (requiredRole && row.role !== requiredRole) {
      next(new ForbiddenError('Insufficient permissions for this resource.'));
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
