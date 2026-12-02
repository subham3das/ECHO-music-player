import { createApp } from './app.js'
import { connectDatabase, disconnectDatabase } from './config/database.js'
import { validateEnv } from './config/env.js'
import { migrateLegacyYoutubeTracksToSongs } from './services/migrationService.js'
import { logger } from './utils/logger.js'

async function startServer() {
  const env = validateEnv()

  await connectDatabase(env.mongoUri)
  await migrateLegacyYoutubeTracksToSongs()

  const app = createApp()
  const server = app.listen(env.port, () => {
    logger.info(`Echo backend listening on port ${env.port}`, { env: env.nodeEnv })
  })

  const shutdown = async (signal) => {
    logger.info(`Received ${signal}, shutting down`)
    server.close(async () => {
      await disconnectDatabase()
      process.exit(0)
    })
  }

  process.on('SIGINT', () => shutdown('SIGINT'))
  process.on('SIGTERM', () => shutdown('SIGTERM'))
}

startServer().catch((error) => {
  logger.error('Failed to start Echo backend', { message: error.message })
  process.exit(1)
})
