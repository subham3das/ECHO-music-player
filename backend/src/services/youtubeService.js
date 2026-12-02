import https from 'node:https'
import { Song } from '../models/Song.js'
import { extractYoutubeMetadata } from './metadataService.js'
import { deleteUserSong } from './songService.js'
import { importYoutubePlaylistForUser } from './youtubePlaylistService.js'
import { extractYoutubeAudioInfo } from './youtubeStreamService.js'
import { detectYoutubeUrl, extractYoutubeId } from '../utils/youtube.js'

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
  mode,
  title,
  artist = '',
  album = '',
  thumbnail,
  channel = '',
  duration = 0,
  playlistFetcher,
  audioInfoExtractor = extractYoutubeAudioInfo,
}) {
  const targetUrl = (url || youtubeUrl || '').trim()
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
  if (existing) {
    return {
      type: 'single',
      duplicate: true,
      track: existing,
    }
  }

  let extractedStream = null
  if (!title?.trim() || !duration || !channel?.trim()) {
    try {
      extractedStream = await audioInfoExtractor(youtubeId)
    } catch {
      extractedStream = null
    }
  }

  const needsOembed =
    (!title?.trim() && !extractedStream?.title) ||
    (!channel?.trim() && !artist?.trim() && !extractedStream?.channel)
  const oembed = needsOembed ? await fetchSingleVideoOembed(youtubeId) : null

  const meta = extractYoutubeMetadata({
    youtubeId,
    title: title || extractedStream?.title || '',
    artist,
    album,
    channel: channel || extractedStream?.channel || '',
    thumbnail: thumbnail || extractedStream?.thumbnail || '',
    duration: duration || extractedStream?.duration || 0,
    oembed,
  })

  const track = await Song.create({
    title: meta.title,
    artist: meta.artist,
    album: meta.album,
    coverImage: meta.coverImage,
    thumbnail: meta.thumbnail,
    sourceType: 'youtube',
    importKind: 'single',
    youtubeUrl: targetUrl,
    youtubeId,
    duration: meta.duration,
    fileSize: extractedStream?.contentLength || 0,
    mimeType: extractedStream?.mimeType || 'audio/mp4',
    uploadedBy: userId,
  })

  return {
    type: 'single',
    duplicate: false,
    track,
  }
}

export async function listYoutubeTracksForUser(userId) {
  return Song.find({ uploadedBy: userId, sourceType: 'youtube' }).sort({ createdAt: -1 })
}

export async function deleteYoutubeTrackForUser(trackId, userId) {
  return deleteUserSong(trackId, userId)
}
