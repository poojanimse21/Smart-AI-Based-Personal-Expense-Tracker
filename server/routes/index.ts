import { Router } from 'express';
import { adminRouter } from './adminRoutes';
import { authRouter } from './authRoutes';
import { budgetRouter } from './budgetRoutes';
import { dashboardRouter } from './dashboardRoutes';
import { ledgerRouter } from './ledgerRoutes';
import { profileRouter } from './profileRoutes';

export const apiRouter = Router();

apiRouter.use('/auth', authRouter);
apiRouter.use('/', profileRouter);
apiRouter.use('/', ledgerRouter);
apiRouter.use('/budgets', budgetRouter);
apiRouter.use('/', dashboardRouter);
apiRouter.use('/admin', adminRouter);
