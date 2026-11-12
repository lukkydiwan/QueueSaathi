import 'dotenv/config';
import { setServers, setDefaultResultOrder } from 'dns';
setServers(['8.8.8.8', '8.8.4.4']);
setDefaultResultOrder('ipv4first');
import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { connectDB } from './config/db.js';
import { connectRedis } from './config/redis.js';
import { setupSocket } from './socket/index.js';
import webhookRouter from './routes/webhook.js';
import queueRouter from './routes/queue.js';
import authRouter from './routes/auth.js';
import testRouter from './routes/test.js';
import razorpayWebhookRouter from './routes/razorpayWebhook.js';
import exemptRouter from './routes/exempt.js';
import logger from './utils/logger.js';

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: process.env.FRONTEND_URL ?? '*' },
});

app.set('io', io);
setupSocket(io);

app.use(helmet());
app.use(cors({ origin: process.env.FRONTEND_URL ?? '*' }));

// Razorpay webhook needs the raw body to verify HMAC signature — must come before express.json()
app.use('/webhook/razorpay', express.raw({ type: 'application/json' }));

app.use('/webhook', express.json());
app.use(express.json());

// Rate limit API routes
app.use(
  '/api',
  rateLimit({ windowMs: 60_000, max: 120, standardHeaders: true, legacyHeaders: false })
);

app.use('/webhook', webhookRouter);
app.use('/webhook/razorpay', razorpayWebhookRouter);
app.use('/api/auth', authRouter);
app.use('/api/queue', queueRouter);
app.use('/api/exempt', exemptRouter);
app.use('/test', testRouter);

app.get('/health', (_, res) => res.json({ status: 'ok' }));

const PORT = process.env.PORT ?? 5000;

async function start() {
  await connectDB();
  await connectRedis();
  httpServer.listen(PORT, () => logger.info(`Server running on port ${PORT}`));
}

start().catch((err) => {
  logger.error('Failed to start', { error: err.message });
  process.exit(1);
});

