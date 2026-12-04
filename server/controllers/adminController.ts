import type { Request, Response } from 'express';
import { adminService } from '../services/adminService';
import { validateTenantStatusInput } from '../validators';

export const adminController = {
  getStatus(_req: Request, res: Response): void {
    res.json(adminService.getConfigStatus());
  },

  bootstrap(req: Request, res: Response): void {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    res.status(201).json(adminService.bootstrap(passcode));
  },

  login(req: Request, res: Response): void {
    const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';
    res.json(adminService.login(passcode));
  },

  getOverview(_req: Request, res: Response): void {
    res.json(adminService.getOverview());
  },

  updateTenantStatus(req: Request, res: Response): void {
    const { nextStatus, reason } = validateTenantStatusInput(req.body ?? {});
    res.json(adminService.updateTenantStatus(req.auth!.userId, req.params.id, nextStatus, reason));
  },

  toggleCategory(req: Request, res: Response): void {
    const isActive = Boolean(req.body?.isActive);
    res.json(adminService.toggleCategory(req.auth!.userId, req.params.id, isActive));
  },

  activateModel(req: Request, res: Response): void {
    res.json(adminService.activateModel(req.auth!.userId, req.params.version));
  },
};
