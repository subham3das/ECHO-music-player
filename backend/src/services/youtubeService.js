import https from 'node:https'
import { YoutubeTrack } from '../models/YoutubeTrack.js'
import { findOwnedDocument } from '../utils/ownership.js'
import { detectYoutubeUrl, extractYoutubeId } from '../utils/youtube.js'
import { extractYoutubeMetadata } from './metadataService.js'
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
  mode,
  title,
  artist = '',
  album = '',
  thumbnail,
  channel = '',
  duration = 0,
  playlistFetcher,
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

  const existing = await YoutubeTrack.findOne({ addedBy: userId, youtubeId })
  if (existing) {
    return {
      type: 'single',
      duplicate: true,
      track: existing,
    }
  }

  const oembed =
    !title?.trim() || (!channel?.trim() && !artist?.trim())
      ? await fetchSingleVideoOembed(youtubeId)
      : null
  const meta = extractYoutubeMetadata({
    youtubeId,
    title,
    artist,
    album,
    channel,
    thumbnail,
    duration,
    oembed,
  })

  const track = await YoutubeTrack.create({
    title: meta.title,
    artist: meta.artist,
    album: meta.album,
    coverImage: meta.coverImage,
    youtubeUrl: targetUrl,
    youtubeId,
    thumbnail: meta.thumbnail,
    channel: meta.channel,
    duration: meta.duration,
    sourceType: 'single',
    addedBy: userId,
  })

  return {
    type: 'single',
    duplicate: false,
    track,
  }
}

export async function listYoutubeTracksForUser(userId) {
  return YoutubeTrack.find({ addedBy: userId }).sort({ createdAt: -1 })
}

export async function deleteYoutubeTrackForUser(trackId, userId) {
  const track = await findOwnedDocument(YoutubeTrack, trackId, userId, {
    label: 'YouTube track',
    ownerField: 'addedBy',
    notFoundCode: 'YOUTUBE_TRACK_NOT_FOUND',
    forbiddenMessage: 'Not authorized to delete this YouTube track',
  })

  await track.deleteOne()
  return { id: track._id.toString() }
}
