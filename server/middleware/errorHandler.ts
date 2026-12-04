import type { NextFunction, Request, Response } from 'express';
import { AppError, NotFoundError } from '../utils/errors';
import { logError } from '../utils/logger';

export function apiNotFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  if (req.path.startsWith('/api')) {
    next(new NotFoundError(`Endpoint not found: ${req.method} ${req.path}`));
    return;
  }
  next();
}

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      error: err.message,
      message: err.message,
      code: err.code,
      ...(err.errors ? { errors: err.errors } : {}),
    });
    return;
  }

  // Handle malformed JSON bodies from express.json()
  if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
    const message = 'Malformed JSON request body.';
    res.status(400).json({
      success: false,
      error: message,
      message,
      code: 'INVALID_JSON',
    });
    return;
  }

  logError({
    event: 'unhandled_error',
    method: req.method,
    path: req.path,
    userId: req.auth?.userId,
    detail: err instanceof Error ? err.message : 'Unknown error',
  });

  const message = 'An unexpected server error occurred. Please try again.';
  res.status(500).json({
    success: false,
    error: message,
    message,
    code: 'INTERNAL_ERROR',
  });
}
