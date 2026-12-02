import { ApiError } from '../utils/ApiError.js'

export function validateBody(schema) {
  return function validateRequest(req, _res, next) {
    const { error, value } = schema.validate(req.body, {
      abortEarly: false,
      stripUnknown: true,
    })

    if (error) {
      const details = error.details.map((item) => item.message)
      next(new ApiError(400, details[0] || 'Validation failed', 'VALIDATION_ERROR', details))
      return
    }

    req.body = value
    next()
  }
}
