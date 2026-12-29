// Runs the server on a port: `npm run dev`, `npm start`, and on Render.
import 'dotenv/config';
import './config/localDns.js';
import { ready } from './config/ready.js';
import { createServer } from './server.js';
import { SITE_DIR } from './site.js';
import logger from './utils/logger.js';

const port = process.env.PORT ?? 5000;

try {
  // Connect first: without Redis, local development switches to memory, and that has to be
  // settled before the Socket.IO adapter is chosen.
  await ready();
  const { server, io } = createServer({ siteDir: SITE_DIR });
  server.listen(port, () => logger.info(`Server running on port ${port}`));

  // The host sends SIGTERM before it replaces the server. Requests in progress finish, and
  // browsers reconnect to the new one.
  process.once('SIGTERM', async () => {
    logger.info('Shutting down');
    await io.close();
    process.exit(0);
  });
} catch (err) {
  logger.error('Failed to start', { error: err.message });
  process.exit(1);
}
