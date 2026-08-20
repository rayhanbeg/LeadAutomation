import mongoose from 'mongoose';
import { config } from './env.js';

// Importing config/env.js above also runs dotenv.config(), so any entrypoint
// that connects to the DB (server, seed script, one-off tools) gets .env loaded
// and reads the same MONGODB_URI. Do not read process.env directly here.

export const connectDB = async () => {
  try {
    await mongoose.connect(config.MONGODB_URI);
    console.log('✓ MongoDB connected successfully');
  } catch (error) {
    console.error('✗ MongoDB connection error:', error);
    process.exit(1);
  }
};

export const disconnectDB = async () => {
  try {
    await mongoose.disconnect();
    console.log('✓ MongoDB disconnected');
  } catch (error) {
    console.error('✗ MongoDB disconnection error:', error);
  }
};
