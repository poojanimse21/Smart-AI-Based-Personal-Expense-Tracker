import type { Request, Response } from 'express';
import type { TransactionType } from '../../src/types';
import { dashboardService } from '../services/dashboardService';
import { insightsService } from '../services/insightsService';
import { reportService } from '../services/reportService';
import { validateMonthParam, validateRecommendationFeedbackInput } from '../validators';

export const dashboardController = {
  health(_req: Request, res: Response): void {
    res.json({ ok: true, timezone: 'Asia/Kolkata', currency: 'INR' });
  },

  getDashboard(req: Request, res: Response): void {
    const period = validateMonthParam(req.query.period, '2026-12');
    res.json(dashboardService.getDashboard(req.auth!.userId, period));
  },

  suggestCategory(req: Request, res: Response): void {
    const description = typeof req.body?.description === 'string' ? req.body.description : '';
    const type: TransactionType = req.body?.type === 'income' ? 'income' : 'expense';
    res.json(insightsService.suggestCategory(req.auth!.userId, description, type));
  },

  getInsights(req: Request, res: Response): void {
    const period = validateMonthParam(req.query.period, '2026-12');
    res.json(insightsService.getInsights(req.auth!.userId, period));
  },

  updateRecommendationFeedback(req: Request, res: Response): void {
    const status = validateRecommendationFeedbackInput(req.body ?? {});
    res.json(insightsService.updateRecommendationFeedback(req.auth!.userId, req.params.id, status));
  },

  markNotificationsRead(req: Request, res: Response): void {
    res.json(insightsService.markAllNotificationsRead(req.auth!.userId));
  },

  getReports(req: Request, res: Response): void {
    res.json(reportService.getSummaries(req.auth!.userId, req.query.granularity));
  },

  exportCsv(req: Request, res: Response): void {
    const csv = reportService.exportCsv(req.auth!.userId);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="rupeeledger-export-ist.csv"');
    res.send(csv);
  },
};
