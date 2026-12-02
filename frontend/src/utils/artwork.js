import API_URL, { ensureHttpsMediaUrl } from '../config/api.js'

export function resolveArtworkUrl(trackOrUrl) {
  const raw =
    typeof trackOrUrl === 'string'
      ? trackOrUrl
      : trackOrUrl?.coverImage || trackOrUrl?.thumbnail || ''
  if (!raw) return ''
  if (/^(https?:|data:|blob:)/i.test(raw)) return ensureHttpsMediaUrl(raw)
  if (!API_URL) return ''
  const originRoot = API_URL.replace(/\/api\/?$/, '')
  const normalizedPath = raw.replace(/^\/+/, '')
  return ensureHttpsMediaUrl(`${originRoot}/${normalizedPath}`)
}
