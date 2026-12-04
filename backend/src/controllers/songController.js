import path from 'node:path'
import {
  browseGlobalSongs,
  createUploadedSong,
  deleteUserSong,
  getHomeFeedForUser,
  getSongCoverData,
  getSongDetailsForUser,
  getSongForUser,
  getSongStreamData,
  getTopUploadersLeaderboard,
  getUploaderProfileForUser,
  listUserSongs,
  recordSongPlay,
  recordSongProgress,
  updateSongForUser,
} from '../services/songService.js'
import { createFileStream } from '../services/storageService.js'
import { sendResponse } from '../utils/apiResponse.js'
import { asyncHandler } from '../utils/asyncHandler.js'
import { generateStreamToken } from '../utils/generateToken.js'

const COVER_MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
}

function parseByteRange(rangeHeader, fileSize) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim())
  if (!match) return null

  const [, rawStart, rawEnd] = match
  let start = rawStart ? Number.parseInt(rawStart, 10) : 0
  let end = rawEnd ? Number.parseInt(rawEnd, 10) : fileSize - 1

  if (!rawStart && rawEnd) {
    const suffixLength = Number.parseInt(rawEnd, 10)
    start = Math.max(0, fileSize - suffixLength)
    end = fileSize - 1
  }

  if (Number.isNaN(start) || Number.isNaN(end) || start > end || start < 0 || end >= fileSize) {
    return null
  }

  return { start, end }
}

export const uploadSong = asyncHandler(async (req, res) => {
  const audioFile = req.files?.audio?.[0] || req.file
  const coverFile = req.files?.coverImage?.[0]

  const song = await createUploadedSong({
    file: audioFile,
    coverFile,
    userId: req.user._id,
    metadataOverrides: req.body,
  })

  return sendResponse(res, {
    statusCode: 201,
    message: 'Song uploaded successfully',
    data: { song },
  })
})

export const updateSong = asyncHandler(async (req, res) => {
  const song = await updateSongForUser({
    songId: req.params.id,
    userId: req.user._id,
    userRole: req.user.role,
    updates: req.body || {},
    coverFile: req.file,
    removeCover: req.body?.removeCover,
  })

  return sendResponse(res, {
    statusCode: 200,
    message: 'Song updated successfully',
    data: { song },
  })
})

export const getSongCover = asyncHandler(async (req, res) => {
  const { filePath, size } = await getSongCoverData(req.params.file)
  const ext = path.extname(req.params.file || '').toLowerCase()
  const contentType = COVER_MIME_BY_EXT[ext] || 'image/jpeg'

  res.writeHead(200, {
    'Content-Length': size,
    'Content-Type': contentType,
    'Cache-Control': 'public, max-age=31536000, immutable',
  })

  createFileStream(filePath).pipe(res)
})

export const getSongs = asyncHandler(async (req, res) => {
  const result = await listUserSongs({
    userId: req.user._id,
    search: req.query.search,
    artist: req.query.artist,
    page: req.query.page,
    limit: req.query.limit,
  })

  return sendResponse(res, {
    statusCode: 200,
    message: 'Songs fetched successfully',
    data: result,
  })
})

export const browseSongs = asyncHandler(async (req, res) => {
  const result = await browseGlobalSongs({
    userId: req.user._id,
    section: req.query.section || 'all',
    search: req.query.search || '',
    page: req.query.page,
    limit: req.query.limit,
  })

  return sendResponse(res, {
    statusCode: 200,
    message: 'Browse songs fetched successfully',
    data: result,
  })
})

export const getHomeFeed = asyncHandler(async (req, res) => {
  const result = await getHomeFeedForUser(req.user._id)

  return sendResponse(res, {
    statusCode: 200,
    message: 'Home feed fetched successfully',
    data: result,
  })
})

export const getLeaderboard = asyncHandler(async (req, res) => {
  const uploaders = await getTopUploadersLeaderboard(req.query.limit)

  return sendResponse(res, {
    statusCode: 200,
    message: 'Top uploaders fetched successfully',
    data: { uploaders },
  })
})

export const getUploaderProfile = asyncHandler(async (req, res) => {
  const profile = await getUploaderProfileForUser(req.params.userId, req.user._id)

  return sendResponse(res, {
    statusCode: 200,
    message: 'Uploader profile fetched successfully',
    data: profile,
  })
})

export const getSongById = asyncHandler(async (req, res) => {
  const song = await getSongDetailsForUser(req.params.id, req.user._id)

  return sendResponse(res, {
    statusCode: 200,
    message: 'Song fetched successfully',
    data: { song },
  })
})

export const recordPlay = asyncHandler(async (req, res) => {
  const result = await recordSongPlay(
    req.params.id,
    req.user._id,
    req.body?.durationPlayed || 0,
  )

  return sendResponse(res, {
    statusCode: 200,
    message: 'Play recorded',
    data: result,
  })
})

export const updatePlayProgress = asyncHandler(async (req, res) => {
  const result = await recordSongProgress(
    req.params.id,
    req.user._id,
    req.body?.progressSec ?? req.body?.durationPlayed ?? 0,
  )

  return sendResponse(res, {
    statusCode: 200,
    message: 'Playback progress updated',
    data: result,
  })
})

export const getStreamToken = asyncHandler(async (req, res) => {
  const song = await getSongForUser(req.params.id, req.user._id)
  const token = generateStreamToken({
    userId: req.user._id,
    songId: song._id,
  })
  const proto = (req.get('x-forwarded-proto') || req.protocol || 'http').split(',')[0].trim()
  const host = req.get('x-forwarded-host') || req.get('host')
  const streamUrl = `${proto}://${host}/api/songs/${song._id.toString()}/stream?token=${encodeURIComponent(token)}`

  return sendResponse(res, {
    statusCode: 200,
    message: 'Stream token generated successfully',
    data: { streamUrl },
  })
})

export const streamSong = asyncHandler(async (req, res) => {
  const rangeHeader = req.headers.range
  const streamData = await getSongStreamData(req.params.id, req.user._id, rangeHeader)
  const { song } = streamData
  const contentType = song.mimeType || streamData.contentType || 'audio/mpeg'

  if (streamData.storage === 'b2') {
    const headers = {
      'Accept-Ranges': 'bytes',
      'Content-Type': contentType,
    }
    if (typeof streamData.contentLength === 'number') {
      headers['Content-Length'] = streamData.contentLength
    }
    if (streamData.contentRange) {
      headers['Content-Range'] = streamData.contentRange
    }

    res.writeHead(streamData.statusCode, headers)
    res.on('close', () => {
      streamData.stream?.destroy?.()
    })
    streamData.stream.on('error', () => {
      if (!res.headersSent) {
        res.status(502).end()
      } else {
        res.end()
      }
    })
    streamData.stream.pipe(res)
    return
  }

  const { filePath, size } = streamData
  if (rangeHeader) {
    const range = parseByteRange(rangeHeader, size)
    if (!range) {
      res.status(416).set('Content-Range', `bytes */${size}`).end()
      return
    }

    const { start, end } = range
    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': end - start + 1,
      'Content-Type': contentType,
    })

    createFileStream(filePath, { start, end }).pipe(res)
    return
  }

  res.writeHead(200, {
    'Content-Length': size,
    'Accept-Ranges': 'bytes',
    'Content-Type': contentType,
  })

  createFileStream(filePath).pipe(res)
})

export const deleteSong = asyncHandler(async (req, res) => {
  const result = await deleteUserSong(req.params.id, req.user._id, req.user.role)

  return sendResponse(res, {
    statusCode: 200,
    message: 'Song deleted successfully',
    data: result,
  })
})
