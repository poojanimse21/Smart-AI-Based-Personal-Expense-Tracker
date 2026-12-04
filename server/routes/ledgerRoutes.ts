import { Router } from 'express';
import { ledgerController } from '../controllers/ledgerController';
import { requireAuth } from '../middleware/auth';

export const ledgerRouter = Router();

ledgerRouter.get('/categories', requireAuth('user'), ledgerController.listCategories);

ledgerRouter.get('/transactions', requireAuth('user'), ledgerController.listTransactions);
ledgerRouter.post('/transactions', requireAuth('user'), ledgerController.createTransaction);
ledgerRouter.patch('/transactions/:id', requireAuth('user'), ledgerController.updateTransaction);
ledgerRouter.delete('/transactions/:id', requireAuth('user'), ledgerController.deleteTransaction);

ledgerRouter.get('/recurring', requireAuth('user'), ledgerController.listRecurring);
ledgerRouter.post('/recurring', requireAuth('user'), ledgerController.createRecurring);
ledgerRouter.post('/recurring/:id/post', requireAuth('user'), ledgerController.postRecurring);
ledgerRouter.delete('/recurring/:id', requireAuth('user'), ledgerController.deleteRecurring);
