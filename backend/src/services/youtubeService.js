import https from 'node:https'
import { ListeningHistory } from '../models/ListeningHistory.js'
import { Song } from '../models/Song.js'
import { serializeSong } from '../utils/songPresenter.js'
import { detectYoutubeUrl, extractYoutubeId } from '../utils/youtube.js'
import { extractYoutubeMetadata } from './metadataService.js'
import { clearEchoMixPoolCache, generateDailyMixes, generateEchoMix } from './echoMixEngine.js'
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
const youtubeSearchCache = new Map()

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
      rawTitle: item.rawTitle || item.title || meta.title,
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
  clearEchoMixPoolCache()
}

export async function getEchoMixForUser(options = {}) {
  const { searcher, ...rest } = options
  return generateEchoMix({
    ...rest,
    searchYoutube: ({ query, limit }) => searchYoutubeTracks({ query, limit, searcher }),
  })
}

export async function getDailyMixesForUser(options = {}) {
  const { searcher, ...rest } = options
  return generateDailyMixes({
    ...rest,
    searchYoutube: ({ query, limit }) => searchYoutubeTracks({ query, limit, searcher }),
  })
}
