import { Router } from 'express';
import { authController } from '../controllers/authController';
import { requireAuth } from '../middleware/auth';
import { rateLimitAuth } from '../middleware/rateLimiter';

export const authRouter = Router();

authRouter.post('/register', rateLimitAuth(), authController.register);
authRouter.post('/login', rateLimitAuth(), authController.login);
authRouter.post('/demo', rateLimitAuth(), authController.demo);
authRouter.post('/reset-request', rateLimitAuth(), authController.resetRequest);
authRouter.post('/reset-confirm', rateLimitAuth(), authController.resetConfirm);
authRouter.post('/logout', requireAuth(), authController.logout);
authRouter.get('/me', requireAuth(), authController.me);
