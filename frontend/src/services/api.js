import axios from 'axios'
import { normalizeApiError } from '../utils/errors.js'

export const AUTH_TOKEN_KEY = 'echo-auth-token'

export const API_URL =
  import.meta.env?.VITE_API_URL ||
  globalThis.process?.env?.VITE_API_URL ||
  'http://localhost:5000/api'

let onUnauthorizedHandler = null

export function setUnauthorizedHandler(handler) {
  onUnauthorizedHandler = handler
}

export function getStoredToken() {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY)
  } catch {
    return null
  }
}

export function setStoredToken(token) {
  try {
    if (token) {
      localStorage.setItem(AUTH_TOKEN_KEY, token)
    } else {
      localStorage.removeItem(AUTH_TOKEN_KEY)
    }
  } catch {
    // Ignore storage quota/availability errors
  }
}

export const api = axios.create({
  baseURL: API_URL,
  timeout: 15000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
})

api.interceptors.request.use(
  (config) => {
    const token = getStoredToken()
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    if (config.data instanceof FormData) {
      delete config.headers['Content-Type']
    }
    return config
  },
  (error) => Promise.reject(normalizeApiError(error)),
)

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const normalized = normalizeApiError(error)
    const requestUrl = error?.config?.url || ''
    const isAuthAttempt =
      requestUrl.includes('/auth/login') || requestUrl.includes('/auth/register')

    if (normalized.status === 401 && !isAuthAttempt) {
      setStoredToken(null)
      onUnauthorizedHandler?.()
    }

    return Promise.reject(normalized)
  },
)
