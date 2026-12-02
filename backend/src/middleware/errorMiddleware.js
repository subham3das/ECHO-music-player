import multer from 'multer'
import { getEnv } from '../config/env.js'
import { logger } from '../utils/logger.js'

function normalizeKnownError(err) {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return { statusCode: 400, message: 'Audio file exceeds maximum size limit of 100MB' }
    }
    return { statusCode: 400, message: err.message }
  }
  if (err.name === 'ValidationError') {
    const messages = Object.values(err.errors || {}).map((item) => item.message)
    return { statusCode: 400, message: messages[0] || 'Validation failed', details: messages }
  }
  if (err.name === 'CastError') {
    return { statusCode: 400, message: `Invalid ${err.path}: ${err.value}` }
  }
  if (err.code === 11000) {
    const fields = Object.keys(err.keyPattern || {})
    return { statusCode: 409, message: `Duplicate value for ${fields.join(', ') || 'field'}` }
  }
  return null
}

export function errorMiddleware(err, req, res, _next) {
  const isDev = getEnv().nodeEnv === 'development'
  const mapped = normalizeKnownError(err)

  const statusCode = mapped?.statusCode || err.statusCode || 500
  const rawMessage = mapped?.message || err.message || 'Internal server error'
  const message = !isDev && statusCode >= 500 ? 'Internal server error' : rawMessage

  logger.error(rawMessage, {
    statusCode,
    code: err.code || 'INTERNAL_SERVER_ERROR',
    path: req.originalUrl,
    method: req.method,
  })

  res.status(statusCode).json({
    success: false,
    message,
    ...(isDev && (mapped?.details || err.details)
      ? { details: mapped?.details || err.details }
      : {}),
    ...(isDev && err.stack ? { stack: err.stack } : {}),
  })
}
