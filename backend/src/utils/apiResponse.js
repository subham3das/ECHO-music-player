export class ApiResponse {
  constructor(statusCode, data = null, message = 'Success') {
    this.success = statusCode < 400
    this.message = message
    this.data = data
  }
}

export function sendResponse(res, { statusCode = 200, message = 'Success', data = null }) {
  return res.status(statusCode).json(new ApiResponse(statusCode, data, message))
}
