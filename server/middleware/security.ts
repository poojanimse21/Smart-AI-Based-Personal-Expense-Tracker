import type { NextFunction, Request, Response } from 'express';
import { getEnvConfig } from '../config/env';
import { logInfo } from '../utils/logger';

const LATENCY_WINDOW = 200;
const recentDurationsMs: number[] = [];

export function getApiP95Ms(): number {
  if (recentDurationsMs.length === 0) return 0;
  const sorted = [...recentDurationsMs].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1);
  return Math.max(1, Math.round(sorted[idx]));
}

export function securityHeaders(_req: Request, res: Response, next: NextFunction): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
}

export function corsPolicy(req: Request, res: Response, next: NextFunction): void {
  const origin = req.headers.origin;
  if (!origin) {
    next();
    return;
  }
  const { allowedOrigins } = getEnvConfig();
  if (allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type,Idempotency-Key');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
}

export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  if (!req.path.startsWith('/api')) {
    next();
    return;
  }
  const startedAt = performance.now();
  res.on('finish', () => {
    const durationMs = Math.round(performance.now() - startedAt);
    recentDurationsMs.push(durationMs);
    if (recentDurationsMs.length > LATENCY_WINDOW) {
      recentDurationsMs.shift();
    }
    logInfo({
      event: 'http_request',
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      durationMs,
      userId: req.auth?.userId,
    });
  });
  next();
}
