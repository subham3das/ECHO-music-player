import https from 'node:https'
import { Song } from '../models/Song.js'
import { User } from '../models/User.js'
import { detectYoutubeUrl, extractYoutubeId } from '../utils/youtube.js'
import { extractYoutubeMetadata } from './metadataService.js'
import { deleteUserSong } from './songService.js'
import { importYoutubePlaylistForUser } from './youtubePlaylistService.js'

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
  if (existing) {
    await User.updateOne({ _id: userId }, { $addToSet: { librarySongs: existing._id } })
    return {
      type: 'single',
      duplicate: true,
      track: existing,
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
    sourceType: 'youtube',
    visibility: 'private',
    importKind: 'single',
    youtubeUrl: targetUrl,
    youtubeId,
    audioFile: '',
    duration: meta.duration,
    mimeType: 'audio/mp4',
    uploadedBy: userId,
  })

  await User.updateOne({ _id: userId }, { $addToSet: { librarySongs: track._id } })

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
