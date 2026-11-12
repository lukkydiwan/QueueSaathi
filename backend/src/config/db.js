import mongoose from 'mongoose';
import { setDefaultResultOrder } from 'dns';
import { setServers } from 'dns';
import logger from '../utils/logger.js';

// Force Google DNS — bypasses system DNS that may block Atlas SRV lookups
setServers(['8.8.8.8', '8.8.4.4']);
setDefaultResultOrder('ipv4first');

export async function connectDB() {
  await mongoose.connect(process.env.MONGO_URI, {
    maxPoolSize: 10,
  });
  logger.info('MongoDB connected');
}
