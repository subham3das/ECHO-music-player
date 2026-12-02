import { Capacitor, CapacitorHttp } from '@capacitor/core'
import axios, { AxiosError } from 'axios'
import API_URL from '../config/api.js'
import { normalizeApiError } from '../utils/errors.js'

export const AUTH_TOKEN_KEY = 'echo-auth-token'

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

function isNativeAndroidRuntime() {
  return (
    typeof window !== 'undefined' &&
    Capacitor.isNativePlatform() &&
    Capacitor.getPlatform() === 'android'
  )
}

function resolveRequestUrl(config) {
  const base = (config.baseURL || '').replace(/\/+$/, '')
  const path = config.url || ''
  if (/^https?:\/\//i.test(path)) return path
  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  return `${base}${normalizedPath}`
}

function flattenHeaders(headers) {
  const out = {}
  if (!headers) return out
  const raw = typeof headers.toJSON === 'function' ? headers.toJSON() : headers
  Object.entries(raw).forEach(([k, v]) => {
    if (v !== undefined && v !== null) {
      out[k] = String(v)
    }
  })
  return out
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer)
  const chunkSize = 0x8000
  let binary = ''
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize))
  }
  return btoa(binary)
}

async function serializeFormData(formData) {
  const entries = []
  for (const [key, value] of formData.entries()) {
    if (typeof Blob !== 'undefined' && value instanceof Blob) {
      const buf = await value.arrayBuffer()
      entries.push({
        key,
        value: arrayBufferToBase64(buf),
        type: 'base64File',
        contentType: value.type || 'application/octet-stream',
        fileName: value.name || 'file',
      })
    } else {
      entries.push({ key, value: String(value), type: 'string' })
    }
  }
  return entries
}

async function nativeCapacitorAdapter(config) {
  const url = resolveRequestUrl(config)
  const method = (config.method || 'GET').toUpperCase()
  const headers = flattenHeaders(config.headers)
  const timeout = config.timeout || 45000

  let data = config.data
  let dataType
  if (typeof FormData !== 'undefined' && data instanceof FormData) {
    delete headers['Content-Type']
    delete headers['content-type']
    data = await serializeFormData(data)
    dataType = 'formData'
  } else if (typeof data === 'string') {
    try {
      data = JSON.parse(data)
    } catch {
      // Keep raw string body if non-JSON
    }
  }

  let response
  try {
    response = await CapacitorHttp.request({
      url,
      method,
      headers,
      params: config.params ? flattenHeaders(config.params) : undefined,
      data,
      dataType,
      connectTimeout: timeout,
      readTimeout: timeout,
    })
  } catch (err) {
    throw new AxiosError(
      err?.message || 'Network Error',
      'ERR_NETWORK',
      config,
    )
  }

  const resObj = {
    data: response.data,
    status: response.status,
    statusText: String(response.status),
    headers: response.headers || {},
    config,
  }

  if (response.status < 200 || response.status >= 300) {
    throw new AxiosError(
      `Request failed with status code ${response.status}`,
      'ERR_BAD_RESPONSE',
      config,
      null,
      resObj,
    )
  }
  return resObj
}

export const api = axios.create({
  baseURL: API_URL || undefined,
  timeout: 45000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
  ...(isNativeAndroidRuntime() ? { adapter: nativeCapacitorAdapter } : {}),
})

api.interceptors.request.use(
  (config) => {
    if (!API_URL && !/^https?:\/\//i.test(config.url || '')) {
      return Promise.reject({
        type: 'network',
        message: 'Backend unavailable. Please check your internet connection.',
        status: null,
        code: 'MISSING_API_URL',
        details: [],
      })
    }

    const token = getStoredToken()
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
    if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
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

export { API_URL }
export default api
