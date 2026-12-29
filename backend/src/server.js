import express from 'express';
import { createServer as createHttpServer } from 'node:http';
import { Server } from 'socket.io';
import { createAdapter } from '@socket.io/redis-adapter';
import cors from 'cors';
import helmet from 'helmet';
import { ready } from './config/ready.js';
import { site } from './site.js';
import { startRedis } from './config/redis.js';
import { setSocketServer } from './services/events.js';
import { setupSocket } from './socket/index.js';
import { asyncHandler, errorHandler, notFound } from './middleware/errors.js';
import { rateLimit } from './middleware/rateLimit.js';
import logger from './utils/logger.js';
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

/** Logs how many addresses the first forwarded request carried. It should equal the hops trusted. */
function logProxiesOnce(trusted) {
  let logged = false;
  return (req, res, next) => {
    const forwarded = req.headers['x-forwarded-for'];
    if (!logged && forwarded) {
      logged = true;
      logger.info('Proxies in front of the app', { trusted, addresses: forwarded.split(',').length });
    }
    next();
  };
}

/**
 * Builds the HTTP server with Express and Socket.IO attached. It does not listen.
 * With `siteDir`, it also serves the built frontend.
 */
export function createServer({ siteDir } = {}) {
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

  // How many proxies the host puts in front of the app. Too many would let a client choose its
  // own IP address, and too few would make all visitors share the proxy's address.
  const hops = Number(process.env.TRUST_PROXY_HOPS || (process.env.VERCEL ? 1 : 0));
  app.set('trust proxy', hops);
  if (hops > 0) app.use(logProxiesOnce(hops));
  app.disable('etag'); // queue responses are live data

  // Older Safari versions do not count a WebSocket to the same host as 'self'.
  app.use(helmet({ contentSecurityPolicy: { directives: { connectSrc: ["'self'", 'wss:'] } } }));
  // Before the database check, so the landing page works even if a database is down.
  const pages = site(siteDir);
  if (pages) app.use(pages);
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
