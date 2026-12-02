import rateLimit from 'express-rate-limit'
import helmet from 'helmet'

export const securityHeaders = helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
})

export const apiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
})
