import { Router } from 'express';
import { dashboardController } from '../controllers/dashboardController';
import { requireAuth } from '../middleware/auth';

export const dashboardRouter = Router();

dashboardRouter.get('/health', dashboardController.health);
dashboardRouter.get('/dashboard', requireAuth('user'), dashboardController.getDashboard);
dashboardRouter.post('/ai/suggest-category', requireAuth('user'), dashboardController.suggestCategory);
dashboardRouter.get('/insights', requireAuth('user'), dashboardController.getInsights);
dashboardRouter.patch(
  '/insights/recommendations/:id',
  requireAuth('user'),
  dashboardController.updateRecommendationFeedback
);
dashboardRouter.post('/notifications/read-all', requireAuth('user'), dashboardController.markNotificationsRead);
dashboardRouter.get('/reports', requireAuth('user'), dashboardController.getReports);
dashboardRouter.get('/reports/export.csv', requireAuth('user'), dashboardController.exportCsv);
