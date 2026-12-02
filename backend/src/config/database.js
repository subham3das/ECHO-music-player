import mongoose from 'mongoose'
import { logger } from '../utils/logger.js'
import { getEnv } from './env.js'

export async function connectDatabase(uriOverride) {
  const mongoUri = uriOverride || getEnv().mongoUri
  if (!mongoUri) {
    throw new Error('MONGODB_URI is required to connect to MongoDB')
  }

  mongoose.set('strictQuery', true)

  try {
    const conn = await mongoose.connect(mongoUri, {
      serverSelectionTimeoutMS: 5000,
    })
    logger.info('Connected to MongoDB', { host: conn.connection.host, db: conn.connection.name })
    return conn
  } catch (error) {
    logger.error('MongoDB connection failed', { message: error.message })
    throw error
  }
}

export async function disconnectDatabase() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect()
    logger.info('Disconnected from MongoDB')
  }
}
