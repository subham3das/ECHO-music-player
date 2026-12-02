import { createWriteStream } from 'node:fs'
import http from 'node:http'
import https from 'node:https'
import { ApiError } from '../utils/ApiError.js'
import { logger } from '../utils/logger.js'
import { saveAudioFromStreamWriter } from './storageService.js'
import { clearYoutubeStreamCache, extractYoutubeAudioInfo } from './youtubeStreamService.js'

const MAX_HEADER_SIZE = 131072
const MAX_DOWNLOAD_BYTES = 100 * 1024 * 1024
const CHUNK_BYTES = 1024 * 1024
const CHUNK_TIMEOUT_MS = 30000

function parseContentRangeTotal(header = '') {
  const match = /\/(\d+)$/.exec(String(header).trim())
  return match ? Number.parseInt(match[1], 10) || 0 : 0
}

function fetchChunkToStream({
  streamUrl,
  userAgent,
  rangeHeader,
  fileStream,
  onChunkData,
  redirectCount = 0,
}) {
  return new Promise((resolve, reject) => {
    if (redirectCount > 5) {
      reject(new ApiError(502, 'Too many redirects while downloading YouTube audio', 'YOUTUBE_DOWNLOAD_FAILED'))
      return
    }

    let parsed
    try {
      parsed = new URL(streamUrl)
    } catch {
      reject(new ApiError(502, 'Invalid YouTube download URL', 'YOUTUBE_DOWNLOAD_FAILED'))
      return
    }

    const lib = parsed.protocol === 'http:' ? http : https
    const headers = {
      ...(userAgent ? { 'User-Agent': userAgent } : {}),
      Accept: '*/*',
      ...(rangeHeader ? { Range: rangeHeader } : {}),
    }

    const req = lib.request(
      parsed,
      {
        method: 'GET',
        headers,
        maxHeaderSize: MAX_HEADER_SIZE,
        timeout: CHUNK_TIMEOUT_MS,
      },
      (res) => {
        const status = res.statusCode || 200

        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume()
          const nextUrl = new URL(res.headers.location, parsed).toString()
          fetchChunkToStream({
            streamUrl: nextUrl,
            userAgent,
            rangeHeader,
            fileStream,
            onChunkData,
            redirectCount: redirectCount + 1,
          }).then(resolve, reject)
          return
        }

        if (status === 403 || status === 410) {
          res.resume()
          resolve({ retryable: true, upstreamStatus: status })
          return
        }

        if (status >= 400) {
          res.resume()
          reject(
            new ApiError(
              502,
              `YouTube audio download failed (HTTP ${status})`,
              'YOUTUBE_DOWNLOAD_FAILED',
            ),
          )
          return
        }

        const contentType = res.headers['content-type'] || ''
        const totalFromRange = parseContentRangeTotal(res.headers['content-range'])
        const headerLength = Number.parseInt(res.headers['content-length'] || '0', 10) || 0
        let chunkBytes = 0

        res.on('data', (chunk) => {
          chunkBytes += chunk.length
          if (!fileStream.write(chunk)) {
            res.pause()
            fileStream.once('drain', () => res.resume())
          }
          onChunkData?.(chunk.length, totalFromRange || headerLength)
        })

        res.on('end', () => {
          resolve({
            retryable: false,
            status,
            contentType,
            chunkBytes,
            totalBytes: status === 206 ? totalFromRange : headerLength || chunkBytes,
          })
        })

        res.on('error', (err) => {
          reject(
            new ApiError(
              502,
              `YouTube audio download interrupted: ${err?.message || 'stream error'}`,
              'YOUTUBE_DOWNLOAD_FAILED',
            ),
          )
        })
      },
    )

    req.on('timeout', () => {
      req.destroy(new Error('YouTube audio download timed out'))
    })
    req.on('error', (err) => {
      if (err instanceof ApiError) {
        reject(err)
        return
      }
      const isTimeout = /timed out/i.test(err?.message || '')
      reject(
        new ApiError(
          isTimeout ? 504 : 502,
          err?.message || 'Failed to download audio from YouTube',
          isTimeout ? 'YOUTUBE_DOWNLOAD_TIMEOUT' : 'YOUTUBE_DOWNLOAD_FAILED',
        ),
      )
    })
    req.end()
  })
}

async function downloadUrlToFile({
  streamUrl,
  userAgent,
  destPath,
  expectedLength = 0,
  onProgress,
}) {
  if (expectedLength > MAX_DOWNLOAD_BYTES) {
    throw new ApiError(413, 'YouTube audio exceeds the 100MB maximum size limit', 'FILE_TOO_LARGE')
  }

  const fileStream = createWriteStream(destPath)
  let streamError = null
  fileStream.on('error', (err) => {
    streamError = new ApiError(
      500,
      `Unable to write downloaded audio file: ${err?.message || 'storage failure'}`,
      'STORAGE_ERROR',
    )
  })

  let offset = 0
  let totalBytes = expectedLength || 0
  let contentType = ''
  let lastReportedPct = -1

  try {
    while (true) {
      if (streamError) throw streamError

      const end = totalBytes > 0 ? Math.min(totalBytes - 1, offset + CHUNK_BYTES - 1) : offset + CHUNK_BYTES - 1
      const rangeHeader = `bytes=${offset}-${end}`

      const chunkOutcome = await fetchChunkToStream({
        streamUrl,
        userAgent,
        rangeHeader,
        fileStream,
        onChunkData: (delta, discoveredTotal) => {
          offset += delta
          if (discoveredTotal > totalBytes) {
            totalBytes = discoveredTotal
          }
          if (offset > MAX_DOWNLOAD_BYTES) {
            throw new ApiError(
              413,
              'YouTube audio exceeds the 100MB maximum size limit',
              'FILE_TOO_LARGE',
            )
          }
          if (totalBytes > 0 && typeof onProgress === 'function') {
            const pct = Math.min(100, Math.round((offset * 100) / totalBytes))
            if (pct !== lastReportedPct && (pct === 100 || pct - lastReportedPct >= 5)) {
              lastReportedPct = pct
              onProgress({
                downloadedBytes: offset,
                totalBytes,
                downloadPercent: pct,
              })
            }
          }
        },
      })

      if (streamError) throw streamError

      if (chunkOutcome.retryable) {
        fileStream.destroy()
        return { retryable: true, upstreamStatus: chunkOutcome.upstreamStatus }
      }

      if (!contentType && chunkOutcome.contentType) {
        contentType = chunkOutcome.contentType
      }
      if (chunkOutcome.totalBytes > totalBytes) {
        totalBytes = chunkOutcome.totalBytes
      }

      if (chunkOutcome.status === 200 || chunkOutcome.chunkBytes === 0 || (totalBytes > 0 && offset >= totalBytes)) {
        break
      }
    }

    await new Promise((resolve, reject) => {
      if (streamError) {
        reject(streamError)
        return
      }
      fileStream.once('finish', resolve)
      fileStream.once('error', (err) =>
        reject(
          new ApiError(
            500,
            `Unable to finish writing downloaded audio file: ${err?.message || 'storage failure'}`,
            'STORAGE_ERROR',
          ),
        ),
      )
      fileStream.end()
    })

    return {
      retryable: false,
      contentType,
      downloadedBytes: offset,
      totalBytes: totalBytes || offset,
    }
  } catch (err) {
    fileStream.destroy()
    throw err
  }
}

export async function downloadYoutubeAudio({
  youtubeId,
  audioInfoExtractor = extractYoutubeAudioInfo,
  onProgress,
}) {
  if (!youtubeId) {
    throw new ApiError(400, 'Missing YouTube video ID', 'INVALID_YOUTUBE_ID')
  }

  const failedClients = []
  let lastUpstreamStatus = null

  for (let attempt = 1; attempt <= 2; attempt++) {
    onProgress?.({
      state: 'fetching_metadata',
      label: 'Fetching metadata',
      progress: 15,
      downloadPercent: 0,
    })

    const extracted = await audioInfoExtractor(youtubeId, { excludeClients: failedClients })
    if (!extracted?.streamUrl) {
      throw new ApiError(
        502,
        'Unable to obtain a downloadable audio stream URL for this YouTube video',
        'YOUTUBE_DOWNLOAD_FAILED',
      )
    }

    onProgress?.({
      state: 'downloading_audio',
      label: 'Downloading audio',
      progress: 25,
      downloadPercent: 0,
      totalBytes: extracted.contentLength || 0,
    })

    let retryInfo = null
    let effectiveMime = extracted.mimeType || 'audio/mp4'

    try {
      const stored = await saveAudioFromStreamWriter({
        mimeType: effectiveMime,
        writeToFile: async (tempPath) => {
          const outcome = await downloadUrlToFile({
            streamUrl: extracted.streamUrl,
            userAgent: extracted.userAgent,
            destPath: tempPath,
            expectedLength: extracted.contentLength || 0,
            onProgress: ({ downloadedBytes, totalBytes, downloadPercent }) => {
              const overall = 25 + Math.round((downloadPercent * 65) / 100)
              onProgress?.({
                state: 'downloading_audio',
                label: 'Downloading audio',
                progress: Math.min(90, overall),
                downloadPercent,
                downloadedBytes,
                totalBytes,
              })
            },
          })

          if (outcome.retryable) {
            retryInfo = outcome
            throw new ApiError(502, 'Retryable upstream rejection', 'RETRYABLE_UPSTREAM')
          }

          if (outcome.contentType) {
            effectiveMime = outcome.contentType.split(';')[0].trim()
          }
        },
      })

      logger.info('Downloaded YouTube audio to local storage', {
        youtubeId,
        key: stored.key,
        size: stored.size,
        mimeType: effectiveMime,
      })

      return {
        ...stored,
        mimeType: effectiveMime,
        title: extracted.title || '',
        channel: extracted.channel || '',
        duration: extracted.duration || 0,
        thumbnail: extracted.thumbnail || '',
      }
    } catch (err) {
      if (retryInfo?.retryable) {
        lastUpstreamStatus = retryInfo.upstreamStatus
        logger.warn('YouTube download received expired/forbidden response; retrying fresh URL', {
          youtubeId,
          client: extracted.client || 'unknown',
          upstreamStatus: lastUpstreamStatus,
          attempt,
        })
        if (extracted.client) {
          failedClients.push(extracted.client)
        }
        clearYoutubeStreamCache()
        continue
      }
      throw err
    }
  }

  throw new ApiError(
    502,
    `YouTube audio download rejected (HTTP ${lastUpstreamStatus || 403}) after retrying`,
    'YOUTUBE_DOWNLOAD_FAILED',
  )
}
