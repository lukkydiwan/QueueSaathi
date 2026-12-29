import mongoose from 'mongoose';
import logger from '../utils/logger.js';

let connection = null;

/** Connects once per process. Warm functions reuse the same pool. */
export function connectDB() {
  connection ??= connect().catch((err) => {
    connection = null; // let the next request try again
    throw err;
  });
  return connection;
}

async function connect() {
  await mongoose.connect(process.env.MONGO_URI, { maxPoolSize: 10, serverSelectionTimeoutMS: 8000 });
  // The unique indexes are what stop double bookings, so wait for them before taking traffic.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  logger.info('MongoDB connected');
}
