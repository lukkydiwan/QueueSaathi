// Runs the server on a port: `npm run dev` and `npm start`.
import 'dotenv/config';
import './config/localDns.js';
import { ready } from './config/ready.js';
import { createServer } from './server.js';
import logger from './utils/logger.js';

const port = process.env.PORT ?? 5000;

try {
  // Connect first: without Redis, local development switches to memory, and that has to be
  // settled before the Socket.IO adapter is chosen.
  await ready();
  createServer().server.listen(port, () => logger.info(`Server running on port ${port}`));
} catch (err) {
  logger.error('Failed to start', { error: err.message });
  process.exit(1);
}
