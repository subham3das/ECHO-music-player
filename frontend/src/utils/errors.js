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
    const requestUrl = error.config?.url || ''

    if (!error.response) {
      const isTimeout =
        error.code === 'ECONNABORTED' || /timeout/i.test(error.message || '')
      console.error(
        isTimeout ? '[Echo API Timeout]' : '[Echo API Network Failure]',
        {
          url: requestUrl,
          code: error.code || 'ERR_NETWORK',
          message: error.message,
        },
      )
      return {
        type: 'network',
        message: 'Backend unavailable. Please check your internet connection.',
        status: null,
        code: isTimeout ? 'TIMEOUT' : error.code || 'NETWORK_ERROR',
        details: [],
      }
    }

    const status = error.response.status
    const data = error.response.data
    const details = Array.isArray(data?.details) ? data.details : []

    if (status === 401 || status >= 500) {
      console.error(`[Echo API HTTP ${status}]`, {
        url: requestUrl,
        code: data?.code || 'API_ERROR',
        message: data?.message || error.message,
      })
    }

    const fallbackMessage =
      status === 401
        ? 'Your session has expired. Please sign in again.'
        : status >= 500
          ? 'Backend unavailable. Please try again shortly.'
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
