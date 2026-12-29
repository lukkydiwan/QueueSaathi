import winston from 'winston';
import { isProduction } from '../config/env.js';

const logger = winston.createLogger({
  level: isProduction() ? 'info' : 'debug',
  silent: process.env.LOG_LEVEL === 'silent',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.printf(({ timestamp, level, message, ...meta }) => {
      const metaStr = Object.keys(meta).length ? JSON.stringify(meta) : '';
      return `${timestamp} [${level.toUpperCase()}] ${message} ${metaStr}`;
    })
  ),
  transports: [new winston.transports.Console()],
});

export default logger;
