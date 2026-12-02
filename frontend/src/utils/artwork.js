import { API_URL } from '../services/api.js'

export function resolveArtworkUrl(trackOrUrl) {
  const raw =
    typeof trackOrUrl === 'string'
      ? trackOrUrl
      : trackOrUrl?.coverImage || trackOrUrl?.thumbnail || ''
  if (!raw) return ''
  if (/^(https?:|data:|blob:)/i.test(raw)) return raw
  const originRoot = API_URL.replace(/\/api\/?$/, '')
  const normalizedPath = raw.replace(/^\/+/, '')
  return `${originRoot}/${normalizedPath}`
}
