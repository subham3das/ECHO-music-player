import { getEnv } from '../config/env.js'
import { loginUser, registerUser } from '../services/authService.js'
import { sendResponse } from '../utils/apiResponse.js'
import { asyncHandler } from '../utils/asyncHandler.js'

function attachTokenCookie(res, token) {
  const { nodeEnv } = getEnv()
  res.cookie('token', token, {
    httpOnly: true,
    secure: nodeEnv === 'production',
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  })
}

export const register = asyncHandler(async (req, res) => {
  const result = await registerUser(req.body)
  attachTokenCookie(res, result.token)

  return sendResponse(res, {
    statusCode: 201,
    message: 'User registered successfully',
    data: result,
  })
})

export const login = asyncHandler(async (req, res) => {
  const result = await loginUser(req.body)
  attachTokenCookie(res, result.token)

  return sendResponse(res, {
    statusCode: 200,
    message: 'Login successful',
    data: result,
  })
})

export const getMe = asyncHandler(async (req, res) => {
  return sendResponse(res, {
    statusCode: 200,
    message: 'Profile fetched successfully',
    data: { user: req.user.toSafeJSON() },
  })
})
