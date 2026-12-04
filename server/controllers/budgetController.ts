import type { Request, Response } from 'express';
import { budgetService } from '../services/budgetService';
import {
  validateCategoryBudgetInput,
  validateMonthParam,
  validateOverallBudgetInput,
} from '../validators';

export const budgetController = {
  getBudget(req: Request, res: Response): void {
    const month = validateMonthParam(req.query.month, '2026-12');
    res.json({ budget: budgetService.getBudgetSummary(req.auth!.userId, month) });
  },

  putOverallBudget(req: Request, res: Response): void {
    const input = validateOverallBudgetInput(req.body ?? {});
    res.json(budgetService.setOverallBudget(req.auth!.userId, input));
  },

  putCategoryBudget(req: Request, res: Response): void {
    const input = validateCategoryBudgetInput(req.body ?? {});
    res.json(budgetService.setCategoryBudget(req.auth!.userId, input));
  },

  deleteCategoryLimit(req: Request, res: Response): void {
    res.json(budgetService.deleteCategoryLimit(req.auth!.userId, req.params.id));
  },
};
