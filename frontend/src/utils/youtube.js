const YOUTUBE_ID_REGEX = /^[a-zA-Z0-9_-]{11}$/
const YOUTUBE_PLAYLIST_REGEX = /^[a-zA-Z0-9_-]{10,}$/
const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'www.youtu.be',
])

function parseHostUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null
  try {
    const parsed = new URL(rawUrl.trim())
    if (!YOUTUBE_HOSTS.has(parsed.hostname.toLowerCase())) return null
    return parsed
  } catch {
    return null
  }
}

export function extractYoutubeVideoId(rawUrl) {
  const parsed = parseHostUrl(rawUrl)
  if (!parsed) return null

  let videoId = ''
  if (parsed.hostname.includes('youtu.be')) {
    videoId = parsed.pathname.split('/').filter(Boolean)[0] || ''
  } else if (parsed.pathname === '/watch') {
    videoId = parsed.searchParams.get('v') || ''
  } else {
    const parts = parsed.pathname.split('/').filter(Boolean)
    if (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') {
      videoId = parts[1] || ''
    }
  }

  return YOUTUBE_ID_REGEX.test(videoId) ? videoId : null
}

export function extractYoutubePlaylistId(rawUrl) {
  const parsed = parseHostUrl(rawUrl)
  if (!parsed) return null

  const listId = parsed.searchParams.get('list') || ''
  return YOUTUBE_PLAYLIST_REGEX.test(listId) ? listId : null
}

export function detectYoutubeUrlType(rawUrl) {
  const parsed = parseHostUrl(rawUrl)
  if (!parsed) return null

  if (parsed.pathname === '/playlist' && extractYoutubePlaylistId(rawUrl)) {
    return 'playlist'
  }
  if (extractYoutubeVideoId(rawUrl)) {
    return 'single'
  }
  if (extractYoutubePlaylistId(rawUrl)) {
    return 'playlist'
  }
  return null
}

export function validateYoutubeUrl(rawUrl, mode) {
  if (!rawUrl || !rawUrl.trim()) {
    return 'YouTube URL is required.'
  }

  const parsed = parseHostUrl(rawUrl)
  if (!parsed) {
    return 'Enter a valid youtube.com or youtu.be link.'
  }

  if (mode === 'playlist') {
    return extractYoutubePlaylistId(rawUrl)
      ? true
      : 'Enter a valid YouTube playlist URL (with list=...).'
  }

  const detected = detectYoutubeUrlType(rawUrl)
  if (!detected) {
    return 'Enter a valid YouTube video or playlist link.'
  }

  return true
}
