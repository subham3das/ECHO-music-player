import path from 'node:path'
import { parseBuffer, parseFile } from 'music-metadata'

const NOISE_BRACKET_RE =
  /[\(\[]\s*(official\s*(music\s*)?(video|audio|lyric\s*video|lyrics|visualizer)|lyric\s*video|lyrics|visualizer|full\s*(video|audio|song)|music\s*video|video\s*song|audio|hd|4k|uhd|hq|1080p|remastered|explicit)\s*[\)\]]/gi

const TRAILING_NOISE_RE =
  /\s*(?:[-–—|]?\s*\b(?:official\s*(?:music\s*)?(?:video|audio|lyric\s*video|lyrics|visualizer)|lyric\s*video|music\s*video|video\s*song|visualizer|lyrics|audio|4k|uhd|hd)\b)+\s*$/gi

function escapeXml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function toSmartTitleCase(text) {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(' ')
}

function normalizeCompareText(value = '') {
  return String(value || '')
    .replace(/\s*-\s*topic$/i, '')
    .replace(/vevo$/i, '')
    .replace(/\bofficial\b/gi, '')
    .replace(/[^a-z0-9]/gi, '')
    .toLowerCase()
}

function matchesChannel(candidate = '', channel = '') {
  const a = normalizeCompareText(candidate)
  const b = normalizeCompareText(channel)
  if (!a || !b || a.length < 2 || b.length < 2) return false
  return a === b || (a.length >= 4 && b.includes(a)) || (b.length >= 4 && a.includes(b))
}

function isPureNoise(text = '') {
  const stripped = String(text || '')
    .replace(NOISE_BRACKET_RE, ' ')
    .replace(TRAILING_NOISE_RE, ' ')
    .replace(/[^a-z0-9]/gi, '')
  return stripped.length === 0
}

function stripNoise(text = '') {
  return String(text || '')
    .replace(NOISE_BRACKET_RE, ' ')
    .replace(TRAILING_NOISE_RE, ' ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[-–—|\s]+|[-–—|\s]+$/g, '')
    .trim()
}

function computeInitials({ artist, title }) {
  const source = artist && artist !== 'Unknown Artist' ? artist : title
  const words = String(source || 'Echo')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (words.length === 0) return 'EC'
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase()
  return `${words[0][0]}${words[1][0]}`.toUpperCase()
}

export function generateFallbackArtwork({ title = 'Echo', artist = 'Unknown Artist' } = {}) {
  const initials = escapeXml(computeInitials({ artist, title }))
  const palettes = [
    ['#4F46E5', '#06B6D4'],
    ['#7C3AED', '#EC4899'],
    ['#0F172A', '#3B82F6'],
    ['#18181B', '#6366F1'],
    ['#0D9488', '#2563EB'],
  ]
  const hash = Array.from(`${artist}:${title}`).reduce((acc, ch) => acc + ch.charCodeAt(0), 0)
  const [c1, c2] = palettes[hash % palettes.length]

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 240" width="240" height="240"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${c1}"/><stop offset="100%" stop-color="${c2}"/></linearGradient></defs><rect width="240" height="240" rx="28" fill="url(#g)"/><circle cx="120" cy="120" r="68" fill="rgba(255,255,255,0.12)"/><text x="120" y="136" text-anchor="middle" font-family="Inter,Arial,sans-serif" font-size="56" font-weight="700" fill="#ffffff" letter-spacing="2">${initials}</text></svg>`
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
}

export function cleanMediaTitle(
  rawTitle = '',
  { channelHint = '', sourceType = 'audio', preserveSplit = false } = {},
) {
  const input = String(rawTitle || '').trim()
  if (!input) return { title: '', artist: '', album: '' }

  // 1) Split on pipes BEFORE stripping noise so we can discard pure-noise pipe segments cleanly
  const rawPipeParts = input.split(/\s*\|\s*/).filter(Boolean)
  const cleanPipeParts = rawPipeParts
    .filter((part) => !isPureNoise(part))
    .map((part) => ({
      raw: part,
      hadNoise: NOISE_BRACKET_RE.test(part) || TRAILING_NOISE_RE.test(part),
      clean: stripNoise(part),
    }))
    .filter((p) => p.clean)

  NOISE_BRACKET_RE.lastIndex = 0
  TRAILING_NOISE_RE.lastIndex = 0

  let mainPartObj = cleanPipeParts[0] || { raw: input, hadNoise: false, clean: stripNoise(input) }
  let artist = ''
  let album = ''

  // Handle "Song Name | Artist" vs "Artist | Song Name" vs "Artist - Song | Album"
  if (!preserveSplit && cleanPipeParts.length >= 2) {
    const first = cleanPipeParts[0].clean
    const second = cleanPipeParts[1].clean
    if (/\s+[-–—]\s+/.test(first) || /\s+by\s+/.test(first)) {
      // First chunk already encodes Artist & Title -> second chunk is movie/album context
      album = second.length <= 80 ? second : ''
    } else if (matchesChannel(first, channelHint) && !matchesChannel(second, channelHint)) {
      artist = first
      mainPartObj = { ...cleanPipeParts[1] }
    } else {
      artist = second
      mainPartObj = { ...cleanPipeParts[0] }
    }
  }

  let mainClean = mainPartObj.clean.replace(/^\d{1,3}\s*[-.)]\s+/, '').trim()
  let title = mainClean

  // 2) Handle "Song Name by Artist" (lowercase " by " avoids false split on "Stand By Me")
  if (!preserveSplit && !artist) {
    const byMatch = /^(.+?)\s+by\s+(.+)$/.exec(mainClean)
    if (byMatch?.[1]?.trim() && byMatch?.[2]?.trim()) {
      title = stripNoise(byMatch[1])
      artist = stripNoise(byMatch[2])
      return { title, artist, album }
    }
  }

  // 3) Handle dash-separated formats: "Song Name - Artist" vs "Artist - Song Name"
  if (!preserveSplit && !artist) {
    const rawWithoutNumericPrefix = mainPartObj.raw.replace(/^\d{1,3}\s*[-.)]\s+/, '').trim()
    const rawDashSegments = rawWithoutNumericPrefix.split(/\s+[-–—]\s+/)

    if (rawDashSegments.length >= 2) {
      const rawLeft = rawDashSegments[0]
      const rawRight = rawDashSegments.slice(1).join(' - ')
      const left = stripNoise(rawLeft)
      const right = stripNoise(rawRight)

      if (left && right) {
        const leftIsChannel = matchesChannel(left, channelHint)
        const rightIsChannel = matchesChannel(right, channelHint)

        if (rightIsChannel && !leftIsChannel) {
          // Channel matches right segment -> "Song Name - Artist"
          title = left
          artist = right
        } else if (leftIsChannel && !rightIsChannel) {
          // Channel matches left segment -> "Artist - Song Name"
          artist = left
          title = right
        } else if (sourceType === 'youtube') {
          // Default YouTube format "Song Name - Artist" unless channel explicitly matched left above
          title = left
          artist = right
        } else {
          // Local file convention "Artist - Song Name"
          artist = left
          title = right
        }
      }
    }
  }

  // Final safety guard: never assign the channel name as the song title if swapped candidate exists
  if (
    channelHint &&
    matchesChannel(title, channelHint) &&
    artist &&
    !matchesChannel(artist, channelHint)
  ) {
    const swapped = title
    title = artist
    artist = swapped
  }

  return {
    title: stripNoise(title) || mainClean,
    artist: stripNoise(artist),
    album: stripNoise(album),
  }
}

export function parseFilenameMetadata(originalname = '') {
  const rawBase = path.basename(originalname || '', path.extname(originalname || '')).trim()
  if (!rawBase) {
    return { title: 'Untitled Track', artist: 'Unknown Artist', album: '' }
  }

  const spaced = rawBase.replace(/_+/g, ' ').trim()
  const cleaned = cleanMediaTitle(spaced, { sourceType: 'audio' })

  let title = cleaned.title || spaced
  let artist = cleaned.artist || ''

  if (!artist && !title.includes(' ') && title.includes('-')) {
    title = title.replace(/-+/g, ' ').trim()
  }

  if (rawBase.includes('_') || title === title.toLowerCase()) {
    title = toSmartTitleCase(title)
  }
  if (artist && (rawBase.includes('_') || artist === artist.toLowerCase())) {
    artist = toSmartTitleCase(artist)
  }

  return {
    title: title || 'Untitled Track',
    artist: artist || 'Unknown Artist',
    album: cleaned.album || '',
  }
}

export function normalizeMetadata(raw = {}) {
  const rawTitle = String(raw.title || '').trim()
  const title = rawTitle || 'Untitled Track'
  const rawArtist = String(raw.artist || '').trim()
  const artist = rawArtist || 'Unknown Artist'
  const rawAlbum = String(raw.album || '').trim()
  const album = rawAlbum || raw.fallbackAlbum || 'Unknown Album'
  const durationNum = Number(raw.duration)
  const duration = Number.isFinite(durationNum) && durationNum > 0 ? Math.round(durationNum) : 0
  const coverImage =
    String(raw.coverImage || raw.thumbnail || '').trim() ||
    generateFallbackArtwork({ title, artist })

  return {
    title,
    artist,
    album,
    coverImage,
    duration,
    ...(raw.genre ? { genre: String(raw.genre).trim() } : { genre: '' }),
    ...(raw.year ? { year: Number(raw.year) } : {}),
  }
}

export async function extractAudioMetadata(source, { originalname, mimetype } = {}) {
  const fileMeta = parseFilenameMetadata(originalname)

  try {
    const parsed =
      typeof source === 'string'
        ? await parseFile(source)
        : await parseBuffer(source, { mimeType: mimetype })
    const { common, format } = parsed

    const embeddedArtist = common.artist?.trim() || common.albumartist?.trim() || ''
    const cleanedEmbeddedTitle = cleanMediaTitle(common.title || '', {
      sourceType: 'audio',
      preserveSplit: Boolean(embeddedArtist),
    })

    const title = cleanedEmbeddedTitle.title || fileMeta.title
    const artist =
      embeddedArtist ||
      cleanedEmbeddedTitle.artist ||
      (fileMeta.artist !== 'Unknown Artist' ? fileMeta.artist : 'Unknown Artist')
    const album =
      common.album?.trim() ||
      cleanedEmbeddedTitle.album ||
      fileMeta.album ||
      'Unknown Album'

    const pic = common.picture?.[0]
    let coverImage = ''
    if (pic?.data?.length) {
      const picMime = pic.format || 'image/jpeg'
      coverImage = `data:${picMime};base64,${Buffer.from(pic.data).toString('base64')}`
    }

    const parsedYear = Number(common.year)
    const year =
      Number.isInteger(parsedYear) && parsedYear >= 1900 && parsedYear <= 2100 ? parsedYear : null

    return normalizeMetadata({
      title,
      artist,
      album,
      genre: common.genre?.[0]?.trim() || '',
      year,
      coverImage,
      duration: format.duration ? Math.round(format.duration) : 0,
    })
  } catch {
    return normalizeMetadata({
      title: fileMeta.title,
      artist: fileMeta.artist,
      album: fileMeta.album || 'Unknown Album',
      genre: '',
      coverImage: '',
      duration: 0,
    })
  }
}

export function extractYoutubeMetadata({
  youtubeId = '',
  title = '',
  channel = '',
  artist = '',
  album = '',
  thumbnail = '',
  coverImage = '',
  duration = 0,
  sourcePlaylistName = '',
  oembed = null,
} = {}) {
  const rawTitle = String(title || oembed?.title || '').trim()
  const rawChannel = String(channel || oembed?.author_name || '').trim()
  const explicitArtist = String(artist || '').trim()
  const explicitTitle = String(title || '').trim()

  // Do not overwrite when both explicit title and explicit artist are already supplied cleanly
  const preserveSplit = Boolean(explicitTitle && explicitArtist)
  const cleaned = cleanMediaTitle(rawTitle, {
    channelHint: rawChannel || explicitArtist,
    sourceType: 'youtube',
    preserveSplit,
  })

  const resolvedTitle =
    cleaned.title || rawTitle || (youtubeId ? `YouTube Track (${youtubeId})` : 'Untitled Track')
  const resolvedArtist =
    explicitArtist ||
    cleaned.artist ||
    rawChannel ||
    'Unknown Artist'
  const resolvedAlbum =
    String(album || '').trim() ||
    cleaned.album ||
    String(sourcePlaylistName || '').trim() ||
    'YouTube'
  const resolvedThumb =
    String(coverImage || thumbnail || oembed?.thumbnail_url || '').trim() ||
    (youtubeId ? `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg` : '')

  const normalized = normalizeMetadata({
    title: resolvedTitle,
    artist: resolvedArtist,
    album: resolvedAlbum,
    coverImage: resolvedThumb,
    duration,
    fallbackAlbum: 'YouTube',
  })

  return {
    ...normalized,
    channel: rawChannel || normalized.artist,
    thumbnail: resolvedThumb || normalized.coverImage,
  }
}
