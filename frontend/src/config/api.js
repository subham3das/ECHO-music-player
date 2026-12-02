function isHttpsPage() {
  return typeof window !== 'undefined' && window.location?.protocol === 'https:'
}

/**
 * Normalizes the backend API base URL from `VITE_API_URL` and enforces HTTPS
 * when running under an HTTPS origin to avoid mixed-content blocks.
 */
export function normalizeBackendUrl(rawUrl) {
  const trimmed = String(rawUrl || '').trim().replace(/\/+$/, '')
  if (!trimmed) return ''
  if (isHttpsPage() && /^http:\/\//i.test(trimmed)) {
    return trimmed.replace(/^http:\/\//i, 'https://')
  }
  return trimmed
}

/**
 * Upgrades insecure HTTP media/image/audio URLs to HTTPS on HTTPS deployments.
 */
export function ensureHttpsMediaUrl(rawUrl) {
  const url = String(rawUrl || '').trim()
  if (!url) return ''
  if (/^(data:|blob:)/i.test(url)) return url
  if (/^http:\/\//i.test(url)) {
    return url.replace(/^http:\/\//i, 'https://')
  }
  return url
}

const API_URL = normalizeBackendUrl(import.meta.env.VITE_API_URL)

if (!API_URL) {
  console.error('Missing VITE_API_URL environment variable')
}

export { API_URL }
export default API_URL
