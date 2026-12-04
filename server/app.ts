import fs from 'node:fs';
import path from 'node:path';
import express, { type Express } from 'express';
import { getEnvConfig } from './config/env';
import { apiNotFoundHandler, errorHandler } from './middleware/errorHandler';
import { corsPolicy, requestLogger, securityHeaders } from './middleware/security';
import { apiRouter } from './routes';

export async function createApp(options: { attachFrontend?: boolean } = {}): Promise<Express> {
  const { attachFrontend = true } = options;
  const { isProd } = getEnvConfig();
  const app = express();

  app.disable('x-powered-by');
  app.use(securityHeaders);
  app.use(corsPolicy);
  app.use(express.json({ limit: '512kb' }));
  app.use(requestLogger);

  app.get('/health', (_req, res) => {
    res.json({ success: true, message: 'Backend is running' });
  });

  app.use('/api', apiRouter);
  app.use(apiNotFoundHandler);

  if (attachFrontend) {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (!isProd || !fs.existsSync(distPath)) {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } else {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.use(errorHandler);
  return app;
}
