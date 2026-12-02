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

export const protect = asyncHandler(async (req, _res, next) => {
  const token = extractToken(req)
  if (!token) {
    throw new ApiError(401, 'Not authorized, token missing', 'UNAUTHORIZED')
  }

  const decoded = verifyToken(token)
  const user = await User.findById(decoded.id)
  if (!user) {
    throw new ApiError(401, 'Not authorized, user no longer exists', 'UNAUTHORIZED')
  }

  req.user = user
  next()
})
