import cookieParser from 'cookie-parser'
import cors from 'cors'
import express from 'express'
import { corsOptions } from './config/cors.js'
import { errorMiddleware } from './middleware/errorMiddleware.js'
import { notFoundHandler } from './middleware/notFound.js'
import { apiRateLimiter, securityHeaders } from './middleware/security.js'
import apiRoutes from './routes/index.js'

export function createApp() {
  const app = express()

  app.disable('x-powered-by')
  app.use(securityHeaders)
  app.use(cors(corsOptions))
  app.use(apiRateLimiter)
  app.use(cookieParser())
  app.use(express.json({ limit: '1mb' }))
  app.use(express.urlencoded({ extended: true, limit: '1mb' }))

  app.use('/api', apiRoutes)

  app.use(notFoundHandler)
  app.use(errorMiddleware)

  return app
}
