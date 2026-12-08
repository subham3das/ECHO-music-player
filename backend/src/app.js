import cookieParser from 'cookie-parser'
import cors from 'cors'
import express from 'express'
import { corsOptions } from './config/cors.js'
import { errorMiddleware } from './middleware/errorMiddleware.js'
import { notFoundHandler } from './middleware/notFound.js'
import { apiRateLimiter, securityHeaders } from './middleware/security.js'
import apiRoutes from './routes/index.js'
import { getCoversDir } from './services/storageService.js'

export function createApp() {
  const app = express()

  app.disable('x-powered-by')
  app.use(securityHeaders)

  const mediaCors = cors({ origin: '*', methods: ['GET', 'HEAD', 'OPTIONS'] })
  app.use('/api/songs/:id/stream', mediaCors)
  app.use('/api/songs/covers', mediaCors)
  app.use('/uploads/covers', mediaCors)

  app.use((req, res, next) => {
    if (
      req.method === 'GET' ||
      req.method === 'HEAD' ||
      req.method === 'OPTIONS'
    ) {
      if (
        /^\/api\/songs\/[^/]+\/stream$/.test(req.path) ||
        req.path.startsWith('/api/songs/covers/') ||
        req.path.startsWith('/uploads/covers/')
      ) {
        return next()
      }
    }
    return cors(corsOptions)(req, res, next)
  })
  app.use(apiRateLimiter)
  app.use(cookieParser())
  app.use(express.json({ limit: '1mb' }))
  app.use(express.urlencoded({ extended: true, limit: '1mb' }))

  // Serve locally stored cover artwork statically at /uploads/covers/<file>
  app.use('/uploads/covers', (req, res, next) => {
    express.static(getCoversDir(), {
      maxAge: '365d',
      immutable: true,
    })(req, res, next)
  })

  app.use('/api', apiRoutes)

  app.use(notFoundHandler)
  app.use(errorMiddleware)

  return app
}
