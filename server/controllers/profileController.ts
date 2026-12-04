import type { Request, Response } from 'express';
import { profileService } from '../services/profileService';
import { validateProfileUpdateInput } from '../validators';

export const profileController = {
  updateProfile(req: Request, res: Response): void {
    const input = validateProfileUpdateInput(req.body ?? {});
    const result = profileService.updateProfile(req.auth!.userId, input);
    res.json(result);
  },

  exportData(req: Request, res: Response): void {
    const password = typeof req.body?.password === 'string' ? req.body.password : undefined;
    const result = profileService.exportAccountData(req.auth!.userId, password);
    res.json(result);
  },

  deleteAccount(req: Request, res: Response): void {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const result = profileService.deleteAccount(req.auth!.userId, password);
    res.json(result);
  },
};
