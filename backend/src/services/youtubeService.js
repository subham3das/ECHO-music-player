import crypto from 'node:crypto'
import https from 'node:https'
import { Song } from '../models/Song.js'
import { ApiError } from '../utils/ApiError.js'
import { extractYoutubeMetadata } from './metadataService.js'
import { deleteUserSong } from './songService.js'
import { deleteFile } from './storageService.js'
import { downloadYoutubeAudio } from './youtubeDownloadService.js'
import { importYoutubePlaylistForUser } from './youtubePlaylistService.js'
import { extractYoutubeAudioInfo } from './youtubeStreamService.js'
import { detectYoutubeUrl, extractYoutubeId } from '../utils/youtube.js'

const IMPORT_JOB_TTL_MS = 15 * 60 * 1000
const importJobs = new Map()

function pruneExpiredJobs() {
  const cutoff = Date.now() - IMPORT_JOB_TTL_MS
  for (const [id, job] of importJobs.entries()) {
    if (job.updatedAt < cutoff) {
      importJobs.delete(id)
    }
  }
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
  mode,
  title,
  artist = '',
  album = '',
  thumbnail,
  channel = '',
  duration = 0,
  playlistFetcher,
  downloadPlaylistTracks = false,
  audioInfoExtractor = extractYoutubeAudioInfo,
  audioDownloader = downloadYoutubeAudio,
  onProgress,
}) {
  onProgress?.({
    state: 'processing_link',
    label: 'Processing link',
    progress: 10,
    downloadPercent: 0,
  })

  const targetUrl = (url || youtubeUrl || '').trim()
  const detected = detectYoutubeUrl(targetUrl, mode)

  if (detected.type === 'playlist') {
    const playlistResult = await importYoutubePlaylistForUser({
      userId,
      url: targetUrl,
      playlistFetcher,
      downloadTracks: downloadPlaylistTracks,
      audioDownloader,
      onProgress,
    })
    onProgress?.({
      state: 'completed',
      label: 'Completed',
      progress: 100,
      downloadPercent: 100,
    })
    return playlistResult
  }

  const youtubeId = detected.videoId || extractYoutubeId(targetUrl)

  const existing = await Song.findOne({ uploadedBy: userId, youtubeId })
  if (existing && existing.audioFile) {
    onProgress?.({
      state: 'completed',
      label: 'Completed',
      progress: 100,
      downloadPercent: 100,
    })
    return {
      type: 'single',
      duplicate: true,
      track: existing,
    }
  }

  const downloaded = await audioDownloader({
    youtubeId,
    audioInfoExtractor,
    onProgress,
  })

  const needsOembed =
    (!title?.trim() && !downloaded.title) ||
    (!channel?.trim() && !artist?.trim() && !downloaded.channel)
  const oembed = needsOembed ? await fetchSingleVideoOembed(youtubeId) : null

  const meta = extractYoutubeMetadata({
    youtubeId,
    title: title || downloaded.title || '',
    artist,
    album,
    channel: channel || downloaded.channel || '',
    thumbnail: thumbnail || downloaded.thumbnail || '',
    duration: duration || downloaded.duration || 0,
    oembed,
  })

  onProgress?.({
    state: 'saving_song',
    label: 'Saving song',
    progress: 95,
    downloadPercent: 100,
  })

  try {
    if (existing) {
      existing.title = existing.title || meta.title
      existing.artist = existing.artist || meta.artist
      existing.album = existing.album || meta.album
      existing.coverImage = existing.coverImage || meta.coverImage
      existing.thumbnail = existing.thumbnail || meta.thumbnail
      existing.duration = existing.duration || meta.duration
      existing.audioFile = downloaded.key
      existing.fileSize = downloaded.size
      existing.mimeType = downloaded.mimeType || 'audio/mp4'
      await existing.save()

      onProgress?.({
        state: 'completed',
        label: 'Completed',
        progress: 100,
        downloadPercent: 100,
      })
      return {
        type: 'single',
        duplicate: true,
        track: existing,
      }
    }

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
      audioFile: downloaded.key,
      duration: meta.duration,
      fileSize: downloaded.size,
      mimeType: downloaded.mimeType || 'audio/mp4',
      uploadedBy: userId,
    })

    onProgress?.({
      state: 'completed',
      label: 'Completed',
      progress: 100,
      downloadPercent: 100,
    })

    return {
      type: 'single',
      duplicate: false,
      track,
    }
  } catch (error) {
    await deleteFile(downloaded.key).catch(() => {})
    throw error
  }
}

export function startYoutubeImportJob(params) {
  pruneExpiredJobs()

  const targetUrl = (params.url || params.youtubeUrl || '').trim()
  detectYoutubeUrl(targetUrl, params.mode)

  const jobId = crypto.randomUUID()
  const job = {
    jobId,
    userId: String(params.userId),
    state: 'processing_link',
    label: 'Processing link',
    progress: 5,
    downloadPercent: 0,
    downloadedBytes: 0,
    totalBytes: 0,
    result: null,
    error: null,
    updatedAt: Date.now(),
  }
  importJobs.set(jobId, job)

  saveYoutubeTrackForUser({
    ...params,
    downloadPlaylistTracks: true,
    onProgress: (update) => {
      const current = importJobs.get(jobId)
      if (!current) return
      Object.assign(current, update, { updatedAt: Date.now() })
    },
  })
    .then((result) => {
      const current = importJobs.get(jobId)
      if (!current) return
      current.state = 'completed'
      current.label = 'Completed'
      current.progress = 100
      current.downloadPercent = 100
      current.result = result
      current.error = null
      current.updatedAt = Date.now()
    })
    .catch((err) => {
      const current = importJobs.get(jobId)
      if (!current) return
      current.state = 'failed'
      current.label = 'Failed'
      current.error = err?.message || 'YouTube import failed'
      current.updatedAt = Date.now()
    })

  return {
    jobId: job.jobId,
    state: job.state,
    label: job.label,
    progress: job.progress,
    downloadPercent: job.downloadPercent,
    downloadedBytes: job.downloadedBytes,
    totalBytes: job.totalBytes,
    result: job.result,
    error: job.error,
  }
}

export function getYoutubeImportJobStatus({ userId, jobId }) {
  pruneExpiredJobs()
  const job = importJobs.get(jobId)
  if (!job) {
    throw new ApiError(404, 'YouTube import job not found', 'IMPORT_JOB_NOT_FOUND')
  }
  if (job.userId !== String(userId)) {
    throw new ApiError(403, 'Not authorized to access this import job', 'FORBIDDEN')
  }
  return {
    jobId: job.jobId,
    state: job.state,
    label: job.label,
    progress: job.progress,
    downloadPercent: job.downloadPercent,
    downloadedBytes: job.downloadedBytes,
    totalBytes: job.totalBytes,
    result: job.result,
    error: job.error,
  }
}

export async function listYoutubeTracksForUser(userId) {
  return Song.find({ uploadedBy: userId, sourceType: 'youtube' }).sort({ createdAt: -1 })
}

export async function deleteYoutubeTrackForUser(trackId, userId) {
  return deleteUserSong(trackId, userId)
}
