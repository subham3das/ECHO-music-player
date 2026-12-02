import { User } from '../models/User.js'
import { ApiError } from '../utils/ApiError.js'

export async function registerUser({ name, email, password, avatar }) {
  const existingUser = await User.findOne({ email: email.toLowerCase() })
  if (existingUser) {
    throw new ApiError(409, 'Email is already registered', 'EMAIL_TAKEN')
  }

  const user = await User.create({ name, email, password, avatar })
  const token = user.generateAuthToken()

  return {
    user: user.toSafeJSON(),
    token,
  }
}

export async function loginUser({ email, password }) {
  const user = await User.findOne({ email: email.toLowerCase() }).select('+password')
  if (!user) {
    throw new ApiError(401, 'Invalid email or password', 'INVALID_CREDENTIALS')
  }

  const isMatch = await user.comparePassword(password)
  if (!isMatch) {
    throw new ApiError(401, 'Invalid email or password', 'INVALID_CREDENTIALS')
  }

  const token = user.generateAuthToken()

  return {
    user: user.toSafeJSON(),
    token,
  }
}
