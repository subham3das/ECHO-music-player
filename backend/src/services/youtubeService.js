import https from 'node:https'
import { Favorite } from '../models/Favorite.js'
import { ListeningHistory } from '../models/ListeningHistory.js'
import { Song } from '../models/Song.js'
import { User } from '../models/User.js'
import { serializeSong } from '../utils/songPresenter.js'
import { detectYoutubeUrl, extractYoutubeId } from '../utils/youtube.js'
import { extractYoutubeMetadata } from './metadataService.js'
import { deleteUserSong } from './songService.js'
import {
  collectByKey,
  importYoutubePlaylistForUser,
  parseDurationLabel,
  postJson,
} from './youtubePlaylistService.js'

const EXTERNAL_SOURCE_TYPES = { $in: ['external', 'youtube'] }
const SEARCH_CACHE_TTL_MS = 5 * 60 * 1000
const SEARCH_CACHE_MAX_ENTRIES = 50
const ECHO_MIX_CACHE_TTL_MS = 10 * 60 * 1000
const ECHO_MIX_CACHE_MAX_ENTRIES = 100
const youtubeSearchCache = new Map()
const echoMixCache = new Map()

const FALLBACK_ECHO_MIX_QUERIES = [
  'chill indie hits official audio',
  'top acoustic pop songs playlist',
  'trending bollywood soulful songs',
  'lofi synthwave chill beats',
]

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function dedupeYoutubeDocsPreserveFirst(docs = [], limit = Infinity) {
  const seen = new Set()
  const out = []
  for (const doc of docs) {
    if (!doc?._id) continue
    const key = doc.youtubeId || doc._id.toString()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(doc)
    if (out.length >= limit) break
  }
  return out
}

function fetchSingleVideoOembed(youtubeId) {
  return new Promise((resolve) => {
    const oembedUrl = `https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v=${youtubeId}&format=json`
    const req = https.get(
      oembedUrl,
      { maxHeaderSize: 65536, timeout: 3000 },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume()
          resolve(null)
          return
        }
        let body = ''
        res.on('data', (chunk) => {
          body += chunk
        })
        res.on('end', () => {
          try {
            resolve(JSON.parse(body))
          } catch {
            resolve(null)
          }
        })
      },
    )
    req.on('timeout', () => req.destroy())
    req.on('error', () => resolve(null))
  })
}

export async function saveYoutubeTrackForUser({
  userId,
  url,
  youtubeUrl,
  youtubeId: providedYoutubeId,
  mode,
  title,
  artist = '',
  album = '',
  thumbnail,
  channel = '',
  duration = 0,
  playlistFetcher,
}) {
  const fallbackUrl = providedYoutubeId
    ? `https://www.youtube.com/watch?v=${providedYoutubeId.trim()}`
    : ''
  const targetUrl = (url || youtubeUrl || fallbackUrl).trim()
  const detected = detectYoutubeUrl(targetUrl, mode)

  if (detected.type === 'playlist') {
    return importYoutubePlaylistForUser({
      userId,
      url: targetUrl,
      playlistFetcher,
    })
  }

  const youtubeId = detected.videoId || extractYoutubeId(targetUrl)

  const existing = await Song.findOne({ sourceType: EXTERNAL_SOURCE_TYPES, youtubeId })
    .sort({ createdAt: 1 })
    .populate('sharedBy', 'name avatar')
    .populate('uploadedBy', 'name avatar')
  if (existing) {
    return {
      type: 'single',
      duplicate: true,
      track: serializeSong(existing),
    }
  }

  const needsOembed = !title?.trim() || (!channel?.trim() && !artist?.trim())
  const oembed = needsOembed ? await fetchSingleVideoOembed(youtubeId) : null

  const meta = extractYoutubeMetadata({
    youtubeId,
    title: title || '',
    artist,
    album,
    channel: channel || '',
    thumbnail: thumbnail || '',
    duration: Number(duration) || 0,
    oembed,
  })

  const track = await Song.create({
    title: meta.title,
    artist: meta.artist,
    album: meta.album,
    coverImage: meta.coverImage,
    thumbnail: meta.thumbnail,
    sourceType: 'external',
    platform: 'youtube',
    externalUrl: targetUrl,
    visibility: 'global',
    importKind: 'single',
    youtubeUrl: targetUrl,
    youtubeId,
    audioFile: '',
    audioKey: '',
    duration: meta.duration,
    mimeType: 'audio/mp4',
    uploadedBy: userId,
    sharedBy: userId,
  })

  await track.populate([
    { path: 'sharedBy', select: 'name avatar' },
    { path: 'uploadedBy', select: 'name avatar' },
  ])

  return {
    type: 'single',
    duplicate: false,
    track: serializeSong(track),
  }
}

export async function listYoutubeTracksForUser() {
  const docs = await Song.find({ sourceType: EXTERNAL_SOURCE_TYPES })
    .populate('sharedBy', 'name avatar')
    .populate('uploadedBy', 'name avatar')
    .sort({ createdAt: 1 })

  // Preserve earliest sharedBy contributor if legacy per-user duplicates exist, then display newest first.
  const uniqueDocs = dedupeYoutubeDocsPreserveFirst(docs).sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  )

  return uniqueDocs.map((track) => serializeSong(track))
}

export async function browseYoutubePicks({ search = '', limit = 30 } = {}) {
  const safeLimit = Math.min(60, Math.max(1, Number.parseInt(limit, 10) || 30))
  const filter = { sourceType: EXTERNAL_SOURCE_TYPES }
  if (search?.trim()) {
    const regex = new RegExp(escapeRegex(search.trim()), 'i')
    filter.$or = [{ title: regex }, { artist: regex }, { album: regex }]
  }

  const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000)
  const [docs, recentStats] = await Promise.all([
    Song.find(filter)
      .populate('sharedBy', 'name avatar')
      .populate('uploadedBy', 'name avatar')
      .sort({ createdAt: 1 }),
    ListeningHistory.aggregate([
      { $match: { playedAt: { $gte: since } } },
      { $group: { _id: '$song', recentPlays: { $sum: 1 } } },
    ]),
  ])

  const recentWeight = new Map(recentStats.map((row) => [row._id.toString(), row.recentPlays]))
  const uniqueDocs = dedupeYoutubeDocsPreserveFirst(docs)

  const recentlySharedDocs = [...uniqueDocs]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, safeLimit)

  const trendingDocs = [...uniqueDocs]
    .sort((a, b) => {
      const scoreA = (recentWeight.get(a._id.toString()) || 0) * 3 + (a.playCount || 0)
      const scoreB = (recentWeight.get(b._id.toString()) || 0) * 3 + (b.playCount || 0)
      if (scoreB !== scoreA) return scoreB - scoreA
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    })
    .slice(0, safeLimit)

  return {
    tracks: recentlySharedDocs.map((doc) => serializeSong(doc)),
    recentlyShared: recentlySharedDocs.map((doc) => serializeSong(doc)),
    trending: trendingDocs.map((doc) => serializeSong(doc)),
  }
}

export async function deleteYoutubeTrackForUser(trackId, userId, userRole = 'user') {
  return deleteUserSong(trackId, userId, userRole)
}

function mapSearchVideoRenderer(item) {
  const youtubeId = item?.videoId
  if (!youtubeId || typeof youtubeId !== 'string' || !/^[a-zA-Z0-9_-]{11}$/.test(youtubeId)) {
    return null
  }

  const rawTitle =
    item.title?.runs?.map((r) => r?.text || '').join('').trim() ||
    item.title?.simpleText?.trim() ||
    ''
  if (!rawTitle) return null

  const channel =
    item.ownerText?.runs?.[0]?.text?.trim() ||
    item.shortBylineText?.runs?.[0]?.text?.trim() ||
    item.longBylineText?.runs?.[0]?.text?.trim() ||
    'YouTube'

  const durationLabel =
    item.lengthText?.simpleText?.trim() ||
    item.lengthText?.runs?.[0]?.text?.trim() ||
    ''
  // Skip live streams without finite duration when marked LIVE
  const isLive =
    !durationLabel &&
    Array.isArray(item.badges) &&
    item.badges.some((b) => /live/i.test(b?.metadataBadgeRenderer?.label || ''))
  if (isLive) return null

  const duration = durationLabel ? parseDurationLabel(durationLabel) : 0
  const thumbnails = item.thumbnail?.thumbnails || []
  const thumbnail =
    thumbnails[thumbnails.length - 1]?.url || `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`
  const youtubeUrl = `https://www.youtube.com/watch?v=${youtubeId}`

  const meta = extractYoutubeMetadata({
    youtubeId,
    title: rawTitle,
    channel,
    thumbnail,
    duration,
  })

  return {
    youtubeId,
    youtubeUrl,
    sourceType: 'youtube',
    title: meta.title,
    rawTitle,
    artist: meta.artist,
    channel,
    duration: meta.duration,
    durationLabel,
    thumbnail: meta.thumbnail,
  }
}

async function fetchYoutubeSearchResults(query, limit = 15) {
  const normalizedKey = query.toLowerCase()
  const cached = youtubeSearchCache.get(normalizedKey)
  if (cached && cached.expiresAt > Date.now() && cached.limit >= limit) {
    return cached.results.slice(0, limit)
  }

  const response = await postJson('https://www.youtube.com/youtubei/v1/search', {
    context: {
      client: {
        clientName: 'WEB',
        clientVersion: '2.20240724.00.00',
      },
    },
    query,
  })

  const renderers = collectByKey(response, 'videoRenderer')
  const seen = new Set()
  const results = []
  for (const renderer of renderers) {
    const mapped = mapSearchVideoRenderer(renderer)
    if (!mapped || seen.has(mapped.youtubeId)) continue
    seen.add(mapped.youtubeId)
    results.push(mapped)
    if (results.length >= 25) break
  }

  if (youtubeSearchCache.size >= SEARCH_CACHE_MAX_ENTRIES) {
    const oldestKey = youtubeSearchCache.keys().next().value
    if (oldestKey !== undefined) youtubeSearchCache.delete(oldestKey)
  }
  youtubeSearchCache.set(normalizedKey, {
    expiresAt: Date.now() + SEARCH_CACHE_TTL_MS,
    limit: 25,
    results,
  })

  return results.slice(0, limit)
}

export function clearYoutubeSearchCache() {
  youtubeSearchCache.clear()
}

export async function searchYoutubeTracks({
  query = '',
  limit = 15,
  searcher,
} = {}) {
  const cleanQuery = String(query || '').trim()
  if (!cleanQuery) return []

  const safeLimit = Math.min(25, Math.max(1, Number.parseInt(limit, 10) || 15))
  const rawResults = searcher
    ? await searcher(cleanQuery, safeLimit)
    : await fetchYoutubeSearchResults(cleanQuery, safeLimit)

  const seenIds = new Set()
  const normalizedResults = []
  for (const item of rawResults || []) {
    const youtubeId = item?.youtubeId
    if (!youtubeId || seenIds.has(youtubeId)) continue
    seenIds.add(youtubeId)
    const youtubeUrl = item.youtubeUrl || `https://www.youtube.com/watch?v=${youtubeId}`
    const meta = extractYoutubeMetadata({
      youtubeId,
      title: item.title || item.rawTitle || '',
      artist: item.artist || '',
      channel: item.channel || '',
      thumbnail: item.thumbnail || '',
      duration: Number(item.duration) || 0,
    })
    normalizedResults.push({
      youtubeId,
      youtubeUrl,
      sourceType: 'youtube',
      title: meta.title,
      artist: meta.artist,
      channel: item.channel || meta.channel || meta.artist,
      duration: meta.duration,
      durationLabel: item.durationLabel || '',
      thumbnail: meta.thumbnail,
    })
    if (normalizedResults.length >= safeLimit) break
  }

  if (normalizedResults.length === 0) return []

  const existingDocs = await Song.find({
    sourceType: EXTERNAL_SOURCE_TYPES,
    youtubeId: { $in: normalizedResults.map((r) => r.youtubeId) },
  })
    .sort({ createdAt: 1 })
    .populate('sharedBy', 'name avatar')
    .populate('uploadedBy', 'name avatar')

  const existingById = new Map()
  for (const doc of existingDocs) {
    if (doc.youtubeId && !existingById.has(doc.youtubeId)) {
      existingById.set(doc.youtubeId, serializeSong(doc))
    }
  }

  return normalizedResults.map((item) => {
    const existingSong = existingById.get(item.youtubeId) || null
    return {
      ...item,
      alreadyExists: Boolean(existingSong),
      existingSong,
    }
  })
}

export function clearEchoMixCache() {
  echoMixCache.clear()
}

const MOOD_MIX_QUERIES = {
  'late-night': {
    label: 'Late Night',
    queries: ['late night chill rnb lofi music mix', 'midnight slow chill vibes songs'],
  },
  chill: {
    label: 'Chill',
    queries: ['chill acoustic indie relaxing music', 'laid back chill songs mix'],
  },
  workout: {
    label: 'Workout',
    queries: ['workout gym high energy hip hop edm', 'cardio pump up music hits'],
  },
  study: {
    label: 'Study',
    queries: ['study focus instrumental lofi beats', 'deep focus ambient study music'],
  },
  drive: {
    label: 'Drive',
    queries: ['night drive synthwave road trip music', 'highway driving chill hits mix'],
  },
  sad: {
    label: 'Sad',
    queries: ['sad emotional acoustic ballads songs', 'heartbreak slow acoustic songs'],
  },
  happy: {
    label: 'Happy',
    queries: ['upbeat feel good pop indie hits', 'happy positive energy music mix'],
  },
}

function isUsableArtistName(name = '') {
  const clean = String(name || '').trim().toLowerCase()
  return Boolean(clean && clean !== 'unknown artist' && clean !== 'unknown' && clean !== 'youtube')
}

function buildEchoMixQueries({ historyRows = [], favoriteRows = [], libraryDocs = [], seedArtist = '', seedTitle = '' }) {
  const queries = []
  const artistCounts = new Map()
  const seedLabels = []

  const cleanSeedTitle = String(seedTitle || '').trim()
  const cleanSeedArtist = String(seedArtist || '').trim()
  if (cleanSeedTitle && isUsableArtistName(cleanSeedArtist)) {
    queries.push(`${cleanSeedTitle} ${cleanSeedArtist} similar songs`)
    seedLabels.push(`${cleanSeedArtist}`)
  } else if (cleanSeedTitle) {
    queries.push(`${cleanSeedTitle} similar music`)
    seedLabels.push(cleanSeedTitle)
  } else if (isUsableArtistName(cleanSeedArtist)) {
    queries.push(`${cleanSeedArtist} best songs audio`)
    seedLabels.push(cleanSeedArtist)
  }

  const recordSongSignal = (song, weight = 1) => {
    if (!song) return
    const artist = String(song.artist || '').trim()
    if (isUsableArtistName(artist)) {
      artistCounts.set(artist, (artistCounts.get(artist) || 0) + weight)
    }
  }

  for (const row of favoriteRows) recordSongSignal(row?.song || row?.youtubeTrack, 3)
  for (const row of historyRows) recordSongSignal(row?.song, 2)
  for (const doc of libraryDocs) recordSongSignal(doc, 2)

  const topArtists = Array.from(artistCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([artist]) => artist)

  for (const artist of topArtists) {
    queries.push(`${artist} mix songs audio`)
    if (seedLabels.length < 3) seedLabels.push(artist)
  }

  const recentTitles = [
    ...favoriteRows.map((r) => r?.song).filter(Boolean),
    ...historyRows.map((r) => r?.song).filter(Boolean),
  ]
    .slice(0, 3)
    .map((s) => (isUsableArtistName(s.artist) ? `${s.title} ${s.artist} mix` : `${s.title} song mix`))

  queries.push(...recentTitles)
  queries.push(...FALLBACK_ECHO_MIX_QUERIES)

  const uniqueQueries = Array.from(new Set(queries.map((q) => q.trim()).filter(Boolean)))
  return {
    queries: uniqueQueries,
    basedOn: seedLabels.length > 0 ? seedLabels.join(' · ') : 'Echo Discovery',
  }
}

export async function getEchoMixForUser({
  userId,
  seedTitle = '',
  seedArtist = '',
  mood = '',
  mode = '',
  excludeYoutubeId = '',
  refresh = false,
  limit = 12,
  searcher,
} = {}) {
  const safeLimit = Math.min(20, Math.max(4, Number.parseInt(limit, 10) || 12))
  const uidStr = userId?.toString() || 'anon'
  const cleanMood = String(mood || '').trim().toLowerCase()
  const cleanMode = String(mode || '').trim().toLowerCase()
  const moodSpec = MOOD_MIX_QUERIES[cleanMood] || null
  const isTrackSeeded = Boolean(seedTitle?.trim() || seedArtist?.trim())
  const cacheKey = moodSpec
    ? `${uidStr}:mood:${cleanMood}`
    : cleanMode === 'surprise'
      ? `${uidStr}:surprise`
      : isTrackSeeded
        ? `${uidStr}:seed:${seedTitle.trim().toLowerCase()}:${seedArtist.trim().toLowerCase()}`
        : `${uidStr}:home`

  const cached = echoMixCache.get(cacheKey)
  if (!refresh && !searcher && cached && cached.expiresAt > Date.now()) {
    const filtered = excludeYoutubeId
      ? cached.tracks.filter((t) => t.youtubeId !== excludeYoutubeId)
      : cached.tracks
    return {
      tracks: filtered.slice(0, safeLimit),
      basedOn: cached.basedOn,
    }
  }

  let queries
  let basedOn

  if (moodSpec) {
    queries = [...moodSpec.queries, 'popular trending music mix']
    basedOn = `${moodSpec.label} Mood Mix`
  } else {
    const [historyRows, favoriteRows, userDoc] = await Promise.all([
      userId
        ? ListeningHistory.find({ user: userId })
            .sort({ playedAt: -1 })
            .limit(20)
            .populate('song', 'title artist youtubeId')
        : [],
      userId
        ? Favorite.find({ user: userId })
            .sort({ createdAt: -1 })
            .limit(15)
            .populate('song', 'title artist youtubeId')
        : [],
      userId ? User.findById(userId).select('librarySongs').lean() : null,
    ])

    const libraryIds = (userDoc?.librarySongs || []).slice(0, 20)
    const libraryDocs =
      libraryIds.length > 0
        ? await Song.find({ _id: { $in: libraryIds } }).select('title artist youtubeId').lean()
        : []

    const built = buildEchoMixQueries({
      historyRows,
      favoriteRows,
      libraryDocs,
      seedArtist,
      seedTitle,
    })
    queries = built.queries
    basedOn = cleanMode === 'surprise' ? `Surprise Radio · ${built.basedOn}` : built.basedOn
  }

  const maxRotate = Math.max(1, Math.min(4, queries.length))
  const rotationOffset =
    cleanMode === 'surprise'
      ? (cached ? (cached.rotation + 1) % maxRotate : Math.floor(Math.random() * maxRotate))
      : refresh
        ? ((cached?.rotation ?? 0) + 1) % maxRotate
        : 0
  const primaryQuery = queries[rotationOffset] || queries[0]
  const secondaryQuery = queries[(rotationOffset + 1) % queries.length]

  const primaryResults = await searchYoutubeTracks({
    query: primaryQuery,
    limit: safeLimit + 4,
    searcher,
  })

  let combined = [...primaryResults]
  if (combined.length < safeLimit && secondaryQuery && secondaryQuery !== primaryQuery) {
    const extraResults = await searchYoutubeTracks({
      query: secondaryQuery,
      limit: safeLimit,
      searcher,
    }).catch(() => [])
    combined = [...combined, ...extraResults]
  }

  const seenYt = new Set()
  if (excludeYoutubeId) seenYt.add(excludeYoutubeId)
  const deduped = []
  for (const item of combined) {
    if (!item?.youtubeId || seenYt.has(item.youtubeId)) continue
    seenYt.add(item.youtubeId)
    deduped.push(item)
    if (deduped.length >= safeLimit + 4) break
  }

  if (!searcher) {
    if (echoMixCache.size >= ECHO_MIX_CACHE_MAX_ENTRIES) {
      const oldestKey = echoMixCache.keys().next().value
      if (oldestKey !== undefined) echoMixCache.delete(oldestKey)
    }
    echoMixCache.set(cacheKey, {
      expiresAt: Date.now() + ECHO_MIX_CACHE_TTL_MS,
      rotation: rotationOffset,
      tracks: deduped,
      basedOn,
    })
  }

  const finalTracks = excludeYoutubeId
    ? deduped.filter((t) => t.youtubeId !== excludeYoutubeId)
    : deduped

  return {
    tracks: finalTracks.slice(0, safeLimit),
    basedOn,
  }
}
