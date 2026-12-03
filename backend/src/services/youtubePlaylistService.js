import https from 'node:https'
import { Song } from '../models/Song.js'
import { ApiError } from '../utils/ApiError.js'
import { serializeSong } from '../utils/songPresenter.js'
import { extractYoutubePlaylistId } from '../utils/youtube.js'
import { extractYoutubeMetadata } from './metadataService.js'

const MAX_HEADER_SIZE = 131072

export function postJson(url, payload) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(payload)
    const req = https.request(
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
          'Accept-Language': 'en-US,en;q=0.9',
        },
        maxHeaderSize: MAX_HEADER_SIZE,
        timeout: 15000,
      },
      (res) => {
        let data = ''
        res.on('data', (chunk) => {
          data += chunk
        })
        res.on('end', () => {
          if (res.statusCode && res.statusCode >= 400) {
            reject(new Error(`YouTube responded with status ${res.statusCode}`))
            return
          }
          try {
            resolve(JSON.parse(data))
          } catch (err) {
            reject(err)
          }
        })
      },
    )

    req.on('timeout', () => {
      req.destroy(new Error('YouTube playlist request timed out'))
    })
    req.on('error', reject)
    req.write(body)
    req.end()
  })
}

export function collectByKey(obj, targetKey, results = []) {
  if (!obj || typeof obj !== 'object') return results
  if (obj[targetKey]) results.push(obj[targetKey])
  for (const value of Object.values(obj)) {
    collectByKey(value, targetKey, results)
  }
  return results
}

export function parseDurationLabel(label = '') {
  const parts = String(label)
    .trim()
    .split(':')
    .map((n) => Number.parseInt(n, 10))
  if (parts.some((n) => Number.isNaN(n) || n < 0)) return 0
  if (parts.length === 2) return parts[0] * 60 + parts[1]
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2]
  return 0
}

function mapLockupItem(item) {
  const videoId = item?.contentId
  if (!videoId || typeof videoId !== 'string') return null

  const meta = item.metadata?.lockupMetadataViewModel
  const title = meta?.title?.content?.trim() || `YouTube Track (${videoId})`
  const channel =
    meta?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[0]?.text?.content?.trim() ||
    'YouTube'

  const badges = collectByKey(item.contentImage, 'thumbnailBadgeViewModel')
  const durationLabel = badges.find((b) => /^\d+:\d{2}(:\d{2})?$/.test(b?.text || ''))?.text
  const duration = durationLabel ? parseDurationLabel(durationLabel) : 0

  const sources = item.contentImage?.thumbnailViewModel?.image?.sources || []
  const thumbnail =
    sources[sources.length - 1]?.url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`

  return {
    youtubeId: videoId,
    youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
    title,
    channel,
    duration,
    thumbnail,
  }
}

function mapLegacyPlaylistItem(item) {
  const videoId = item?.videoId
  if (!videoId || typeof videoId !== 'string') return null

  const title =
    item.title?.runs?.[0]?.text?.trim() ||
    item.title?.simpleText?.trim() ||
    `YouTube Track (${videoId})`
  const channel = item.shortBylineText?.runs?.[0]?.text?.trim() || 'YouTube'
  const duration = Number.parseInt(item.lengthSeconds, 10) || 0
  const thumbnails = item.thumbnail?.thumbnails || []
  const thumbnail =
    thumbnails[thumbnails.length - 1]?.url || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`

  return {
    youtubeId: videoId,
    youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
    title,
    channel,
    duration,
    thumbnail,
  }
}

export async function fetchYoutubePlaylistMetadata(playlistId) {
  const response = await postJson('https://www.youtube.com/youtubei/v1/browse', {
    context: {
      client: {
        clientName: 'WEB',
        clientVersion: '2.20240724.00.00',
      },
    },
    browseId: `VL${playlistId}`,
  })

  const playlistTitle =
    response?.metadata?.playlistMetadataRenderer?.title?.trim() || 'YouTube Playlist'

  const lockups = collectByKey(response, 'lockupViewModel').map(mapLockupItem).filter(Boolean)
  const legacy =
    lockups.length > 0
      ? []
      : collectByKey(response, 'playlistVideoRenderer').map(mapLegacyPlaylistItem).filter(Boolean)

  const rawVideos = lockups.length > 0 ? lockups : legacy
  const seenIds = new Set()
  const videos = rawVideos.filter((video) => {
    if (seenIds.has(video.youtubeId)) return false
    seenIds.add(video.youtubeId)
    return true
  })

  if (videos.length === 0) {
    throw new ApiError(
      404,
      'No playable videos found in this YouTube playlist (it may be private or empty)',
      'EMPTY_YOUTUBE_PLAYLIST',
    )
  }

  return {
    playlistId,
    playlistName: playlistTitle,
    videos,
  }
}

export async function importYoutubePlaylistForUser({
  userId,
  url,
  playlistFetcher = fetchYoutubePlaylistMetadata,
}) {
  const playlistId = extractYoutubePlaylistId(url)
  const { playlistName, videos } = await playlistFetcher(playlistId)

  const existing = await Song.find({
    sourceType: { $in: ['external', 'youtube'] },
    youtubeId: { $in: videos.map((v) => v.youtubeId) },
  }).select('youtubeId')

  const existingIds = new Set(existing.map((doc) => doc.youtubeId))
  const newDocs = videos
    .filter((video) => !existingIds.has(video.youtubeId))
    .map((video) => {
      const meta = extractYoutubeMetadata({
        ...video,
        sourcePlaylistName: playlistName,
      })
      return {
        title: meta.title,
        artist: meta.artist,
        album: meta.album,
        coverImage: meta.coverImage,
        thumbnail: meta.thumbnail,
        sourceType: 'external',
        platform: 'youtube',
        externalUrl: video.youtubeUrl,
        visibility: 'global',
        importKind: 'playlist',
        youtubeId: video.youtubeId,
        youtubeUrl: video.youtubeUrl,
        youtubePlaylistId: playlistId,
        sourcePlaylistName: playlistName,
        duration: meta.duration,
        mimeType: 'audio/mp4',
        uploadedBy: userId,
        sharedBy: userId,
      }
    })

  const createdTracks = newDocs.length > 0 ? await Song.insertMany(newDocs) : []
  if (createdTracks.length > 0) {
    await Song.populate(createdTracks, [
      { path: 'sharedBy', select: 'name avatar' },
      { path: 'uploadedBy', select: 'name avatar' },
    ])
  }

  return {
    type: 'playlist',
    playlistId,
    playlistName,
    totalCount: videos.length,
    addedCount: createdTracks.length,
    skippedCount: videos.length - createdTracks.length,
    tracks: createdTracks.map((doc) => serializeSong(doc)),
  }
}
