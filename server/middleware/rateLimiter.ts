import type { NextFunction, Request, Response } from 'express';
import { TooManyRequestsError } from '../utils/errors';

const rateBuckets = new Map<string, number[]>();

export function rateLimitAuth(maxHits = 25, windowMs = 60_000) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const key = `${req.ip || 'unknown'}:${req.path}`;
    const now = Date.now();
    const hits = (rateBuckets.get(key) ?? []).filter((t) => now - t < windowMs);
    if (hits.length >= maxHits) {
      next(new TooManyRequestsError());
      return;
    }
    hits.push(now);
    rateBuckets.set(key, hits);
    next();
  };
}

export function clearRateLimitBuckets(): void {
  rateBuckets.clear();
}
