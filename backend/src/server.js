import express from 'express';
import { createServer as createHttpServer } from 'node:http';
import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import cors from 'cors';
import helmet from 'helmet';
import { ready } from './config/ready.js';
import { startRedis } from './config/redis.js';
import { setSocketServer } from './services/events.js';
import { setupSocket } from './socket/index.js';
import { asyncHandler, errorHandler, notFound } from './middleware/errors.js';
import { rateLimit } from './middleware/rateLimit.js';
import { bearerToken, verifyDemoToken, verifyStaffToken } from './utils/tokens.js';
import webhookRouter from './routes/webhook.js';
import queueRouter from './routes/queue.js';
import authRouter from './routes/auth.js';
import razorpayWebhookRouter from './routes/razorpayWebhook.js';
import exemptRouter from './routes/exempt.js';
import demoRouter from './routes/demo.js';

/**
 * A clinic's staff, or several demo visitors in one office, share an IP address. Anyone with a
 * valid token gets their own allowance, and everyone else is counted by address.
 */
function sessionOrIp(req) {
  const token = bearerToken(req);
  const session = verifyStaffToken(token) ?? verifyDemoToken(token);
  return session ? `${session.clinicId}:${session.staffId ?? 'visitor'}` : req.ip;
}

/** Builds the HTTP server with Express and Socket.IO attached. It does not listen. */
export function createServer() {
  const app = express();
  const server = createHttpServer(app);
  const io = new Server(server, {
    path: '/api/socket.io',
    transports: ['websocket'], // long-polling needs sticky sessions, which Vercel Functions do not have
    serveClient: false,
  });

  // An event sent by one function must reach browsers connected to another.
  const redis = startRedis();
  if (redis) io.adapter(createAdapter(redis.pub, redis.sub));
  setupSocket(io);
  setSocketServer(io);

  // On Vercel exactly one proxy sits in front of the function. Locally there is none, and
  // trusting the header there would let a client choose its own IP address.
  app.set('trust proxy', process.env.VERCEL ? 1 : false);
  app.disable('etag'); // queue responses are live data

  app.use(helmet());
  // The site and the API share one domain. CORS is only needed if a separate frontend is configured.
  if (process.env.FRONTEND_URL) app.use(cors({ origin: process.env.FRONTEND_URL }));
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.use(asyncHandler(async (req, res, next) => {
    await ready();
    next();
  }));

  app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

  // Webhook signatures are computed over the exact bytes sent, so these routes keep the raw body.
  // They come before the rate limit: Meta and Razorpay send many events from few addresses.
  app.use('/api/webhook', express.raw({ type: () => true, limit: '1mb' }));
  app.use('/api/webhook/razorpay', razorpayWebhookRouter);
  app.use('/api/webhook', webhookRouter);

  app.use('/api', rateLimit({ name: 'api', max: 240, windowSec: 60, keyFor: sessionOrIp }));
  app.use(express.json({ limit: '20kb' }));
  app.use('/api/auth', authRouter);
  app.use('/api/queue', queueRouter);
  app.use('/api/exempt', exemptRouter);
  app.use('/api/demo', demoRouter);

  app.use(notFound);
  app.use(errorHandler);

  return { app, server, io };
}
