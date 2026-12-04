import 'dotenv/config';
import { createApp } from './server/app';
import { getEnvConfig } from './server/config/env';
import { initSchema, seedInitialData } from './server/db';

async function startServer() {
  initSchema();
  seedInitialData();

  const { port } = getEnvConfig();
  const app = await createApp({ attachFrontend: true });

  app.listen(port, '0.0.0.0', () => {
    console.log(`RupeeLedger AI running on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start RupeeLedger AI server:', err);
  process.exit(1);
});
