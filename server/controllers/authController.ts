import type { Request, Response } from 'express';
import { authService } from '../services/authService';
import {
  validateEmail,
  validateLoginInput,
  validateRegisterInput,
  validateResetConfirmInput,
} from '../validators';

export const authController = {
  register(req: Request, res: Response): void {
    const input = validateRegisterInput(req.body ?? {});
    const result = authService.register(input);
    res.status(201).json(result);
  },

  login(req: Request, res: Response): void {
    const input = validateLoginInput(req.body ?? {});
    const result = authService.login(input);
    res.json(result);
  },

  demo(_req: Request, res: Response): void {
    const result = authService.loginDemo();
    res.json(result);
  },

  resetRequest(req: Request, res: Response): void {
    const email = validateEmail(req.body?.email);
    const result = authService.requestPasswordReset(email);
    res.json(result);
  },

  resetConfirm(req: Request, res: Response): void {
    const input = validateResetConfirmInput(req.body ?? {});
    const result = authService.confirmPasswordReset(input);
    res.json(result);
  },

  logout(req: Request, res: Response): void {
    const result = authService.logout(req.auth!.sessionId);
    res.json(result);
  },

  me(req: Request, res: Response): void {
    const result = authService.getCurrentUser(req.auth!.userId);
    res.json(result);
  },
};
