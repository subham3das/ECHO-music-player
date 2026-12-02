import jwt from 'jsonwebtoken'
import { getEnv } from '../config/env.js'
import { ApiError } from './ApiError.js'

function requireJwtSecret() {
  const { jwtSecret } = getEnv()
  if (!jwtSecret) {
    throw new ApiError(500, 'JWT_SECRET is not configured', 'CONFIG_ERROR')
  }
  return jwtSecret
}

export function generateToken(payload, options = {}) {
  const { jwtExpire } = getEnv()
  return jwt.sign(payload, requireJwtSecret(), {
    expiresIn: jwtExpire,
    ...options,
  })
}

export function generateStreamToken({ userId, songId }, options = {}) {
  return generateToken(
    {
      userId: String(userId),
      songId: String(songId),
      purpose: 'stream',
    },
    {
      expiresIn: '5m',
      ...options,
    },
  )
}

export function verifyToken(token) {
  try {
    return jwt.verify(token, requireJwtSecret())
  } catch {
    throw new ApiError(401, 'Invalid or expired authentication token', 'UNAUTHORIZED')
  }
}
