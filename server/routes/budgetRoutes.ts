import { Router } from 'express';
import { budgetController } from '../controllers/budgetController';
import { requireAuth } from '../middleware/auth';

export const budgetRouter = Router();

budgetRouter.get('/', requireAuth('user'), budgetController.getBudget);
budgetRouter.put('/', requireAuth('user'), budgetController.putOverallBudget);
budgetRouter.put('/category', requireAuth('user'), budgetController.putCategoryBudget);
budgetRouter.delete('/category/:id', requireAuth('user'), budgetController.deleteCategoryLimit);
