import { Router } from 'express';
import { adminController } from '../controllers/adminController';
import { requireAuth } from '../middleware/auth';
import { rateLimitAuth } from '../middleware/rateLimiter';

export const adminRouter = Router();

adminRouter.get('/status', adminController.getStatus);
adminRouter.post('/bootstrap', rateLimitAuth(), adminController.bootstrap);
adminRouter.post('/login', rateLimitAuth(), adminController.login);

adminRouter.get('/overview', requireAuth('admin'), adminController.getOverview);
adminRouter.patch('/tenants/:id/status', requireAuth('admin'), adminController.updateTenantStatus);
adminRouter.patch('/categories/:id', requireAuth('admin'), adminController.toggleCategory);
adminRouter.post('/models/:version/activate', requireAuth('admin'), adminController.activateModel);
