import https from 'node:https'
import { Song } from '../models/Song.js'
import { serializeSong } from '../utils/songPresenter.js'
import { detectYoutubeUrl, extractYoutubeId } from '../utils/youtube.js'
import { extractYoutubeMetadata } from './metadataService.js'
import { deleteUserSong } from './songService.js'
import { importYoutubePlaylistForUser } from './youtubePlaylistService.js'

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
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

  const existing = await Song.findOne({ uploadedBy: userId, youtubeId })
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

export async function listYoutubeTracksForUser(userId) {
  const tracks = await Song.find({
    sourceType: { $in: ['external', 'youtube'] },
    $or: [{ sharedBy: userId }, { uploadedBy: userId }],
  })
    .populate('sharedBy', 'name avatar')
    .populate('uploadedBy', 'name avatar')
    .sort({ createdAt: -1 })

  return tracks.map((track) => serializeSong(track))
}

export async function browseYoutubePicks({ search = '', limit = 30 } = {}) {
  const safeLimit = Math.min(60, Math.max(1, Number.parseInt(limit, 10) || 30))
  const filter = { sourceType: { $in: ['external', 'youtube'] } }
  if (search?.trim()) {
    const regex = new RegExp(escapeRegex(search.trim()), 'i')
    filter.$or = [{ title: regex }, { artist: regex }, { album: regex }]
  }

  const docs = await Song.find(filter)
    .populate('sharedBy', 'name avatar')
    .populate('uploadedBy', 'name avatar')
    .sort({ createdAt: -1 })
    .limit(safeLimit * 2)

  const seenYoutubeIds = new Set()
  const uniqueDocs = []
  for (const doc of docs) {
    const key = doc.youtubeId || doc._id.toString()
    if (seenYoutubeIds.has(key)) continue
    seenYoutubeIds.add(key)
    uniqueDocs.push(doc)
    if (uniqueDocs.length >= safeLimit) break
  }

  return uniqueDocs.map((doc) => serializeSong(doc))
}

export async function deleteYoutubeTrackForUser(trackId, userId) {
  return deleteUserSong(trackId, userId)
}
