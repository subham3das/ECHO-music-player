import { ApiError } from './ApiError.js'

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

function parseYoutubeUrlObject(rawUrl) {
  let parsed
  try {
    parsed = new URL(rawUrl)
  } catch {
    throw new ApiError(400, 'Invalid YouTube URL', 'INVALID_YOUTUBE_URL')
  }

  if (!YOUTUBE_HOSTS.has(parsed.hostname.toLowerCase())) {
    throw new ApiError(400, 'URL must be from youtube.com or youtu.be', 'INVALID_YOUTUBE_URL')
  }

  return parsed
}

export function extractYoutubeId(rawUrl) {
  const parsed = parseYoutubeUrlObject(rawUrl)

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

  if (!YOUTUBE_ID_REGEX.test(videoId)) {
    throw new ApiError(400, 'Could not extract a valid YouTube video ID', 'INVALID_YOUTUBE_URL')
  }

  return videoId
}

export function extractYoutubePlaylistId(rawUrl) {
  const parsed = parseYoutubeUrlObject(rawUrl)
  const listId = parsed.searchParams.get('list') || ''

  if (!YOUTUBE_PLAYLIST_REGEX.test(listId)) {
    throw new ApiError(
      400,
      'Could not extract a valid YouTube playlist ID',
      'INVALID_YOUTUBE_PLAYLIST_URL',
    )
  }

  return listId
}

export function detectYoutubeUrl(rawUrl, preferredMode) {
  const parsed = parseYoutubeUrlObject(rawUrl)
  const listId = parsed.searchParams.get('list') || ''
  const isPlaylistPath = parsed.pathname === '/playlist'

  if (isPlaylistPath || (preferredMode === 'playlist' && YOUTUBE_PLAYLIST_REGEX.test(listId))) {
    return {
      type: 'playlist',
      playlistId: extractYoutubePlaylistId(rawUrl),
    }
  }

  return {
    type: 'single',
    videoId: extractYoutubeId(rawUrl),
  }
}
