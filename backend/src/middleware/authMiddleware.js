import { User } from '../models/User.js'
import { ApiError } from '../utils/ApiError.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { verifyToken } from '../utils/generateToken.js'

function extractToken(req) {
  const authHeader = req.headers.authorization || ''
  const [scheme, bearerToken] = authHeader.split(' ')
  if (scheme === 'Bearer' && bearerToken) {
    return bearerToken
  }
  return req.cookies?.token || null
}

async function resolveUserFromAuthToken(token) {
  const decoded = verifyToken(token)
  const user = await User.findById(decoded.id)
  if (!user) {
    throw new ApiError(401, 'Not authorized, user no longer exists', 'UNAUTHORIZED')
  }
  return user
}

export const protect = asyncHandler(async (req, _res, next) => {
  const token = extractToken(req)
  if (!token) {
    throw new ApiError(401, 'Not authorized, token missing', 'UNAUTHORIZED')
  }

  req.user = await resolveUserFromAuthToken(token)
  next()
})

export const protectStream = asyncHandler(async (req, _res, next) => {
  const rawQueryToken = req.query?.token
  if (rawQueryToken !== undefined) {
    const queryToken = typeof rawQueryToken === 'string' ? rawQueryToken.trim() : ''
    if (!queryToken) {
      throw new ApiError(401, 'Not authorized, stream token missing', 'UNAUTHORIZED')
    }

    const decoded = verifyToken(queryToken)
    if (decoded.purpose !== 'stream' || !decoded.userId || !decoded.songId) {
      throw new ApiError(401, 'Invalid stream token', 'UNAUTHORIZED')
    }
    if (String(decoded.songId) !== String(req.params.id)) {
      throw new ApiError(401, 'Stream token does not match requested song', 'UNAUTHORIZED')
    }

    const user = await User.findById(decoded.userId)
    if (!user) {
      throw new ApiError(401, 'Not authorized, user no longer exists', 'UNAUTHORIZED')
    }

    req.user = user
    next()
    return
  }

  const token = extractToken(req)
  if (!token) {
    throw new ApiError(401, 'Not authorized, token missing', 'UNAUTHORIZED')
  }

  req.user = await resolveUserFromAuthToken(token)
  next()
})
