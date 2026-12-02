import axios from 'axios'

export function classifyError(error) {
  if (!error) return 'unknown'
  if (error.type) return error.type
  if (error.status === 401 || error.status === 403) return 'auth'
  if (error.status === 400 || error.status === 422) return 'validation'
  if (!error.status) return 'network'
  return 'server'
}

export function normalizeApiError(error) {
  if (axios.isAxiosError(error)) {
    if (!error.response) {
      return {
        type: 'network',
        message: 'Unable to reach server. Check your connection and try again.',
        status: null,
        code: error.code || 'NETWORK_ERROR',
        details: [],
      }
    }

    const status = error.response.status
    const data = error.response.data
    const details = Array.isArray(data?.details) ? data.details : []
    const fallbackMessage =
      status === 401
        ? 'Your session has expired. Please sign in again.'
        : 'Request failed. Please try again.'

    return {
      type: classifyError({ status }),
      message: data?.message || fallbackMessage,
      status,
      code: data?.code || 'API_ERROR',
      details,
    }
  }

  if (error && typeof error === 'object' && 'type' in error && 'message' in error) {
    return error
  }

  if (error instanceof Error) {
    return {
      type: 'unknown',
      message: error.message,
      status: null,
      code: 'CLIENT_ERROR',
      details: [],
    }
  }

  return {
    type: 'unknown',
    message: 'An unexpected error occurred.',
    status: null,
    code: 'UNKNOWN_ERROR',
    details: [],
  }
}

export function getErrorMessage(error, fallback = 'Something went wrong.') {
  const normalized = normalizeApiError(error)
  return normalized.message || fallback
}
