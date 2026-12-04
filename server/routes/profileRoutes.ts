import { Router } from 'express';
import { profileController } from '../controllers/profileController';
import { requireAuth } from '../middleware/auth';

export const profileRouter = Router();

profileRouter.patch('/profile', requireAuth('user'), profileController.updateProfile);
profileRouter.post('/privacy/export', requireAuth('user'), profileController.exportData);
profileRouter.post('/privacy/delete', requireAuth('user'), profileController.deleteAccount);
