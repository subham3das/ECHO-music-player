import {
  browseYoutubePicks,
  deleteYoutubeTrackForUser,
  getDailyMixesForUser,
  getEchoMixForUser,
  listYoutubeTracksForUser,
  saveYoutubeTrackForUser,
  searchYoutubeTracks,
} from '../services/youtubeService.js'
import { sendResponse } from '../utils/apiResponse.js'
import { asyncHandler } from '../utils/asyncHandler.js'

export const saveTrack = asyncHandler(async (req, res) => {
  const result = await saveYoutubeTrackForUser({
    userId: req.user._id,
    ...req.body,
  })

  if (result.type === 'playlist') {
    return sendResponse(res, {
      statusCode: 201,
      message: `Synced ${result.addedCount} YouTube ${result.addedCount === 1 ? 'track' : 'tracks'}`,
      data: result,
    })
  }

  return sendResponse(res, {
    statusCode: result.duplicate ? 200 : 201,
    message: result.duplicate ? 'YouTube track already in library' : 'YouTube metadata synced to library',
    data: result,
  })
})

export const getTracks = asyncHandler(async (req, res) => {
  const tracks = await listYoutubeTracksForUser(req.user._id)

  return sendResponse(res, {
    statusCode: 200,
    message: 'YouTube tracks fetched successfully',
    data: { tracks },
  })
})

export const browseTracks = asyncHandler(async (req, res) => {
  const result = await browseYoutubePicks({
    search: req.query.search || '',
    limit: req.query.limit,
  })

  return sendResponse(res, {
    statusCode: 200,
    message: 'YouTube Picks fetched successfully',
    data: result,
  })
})

export const searchTracks = asyncHandler(async (req, res) => {
  const results = await searchYoutubeTracks({
    query: req.query.q || req.query.search || '',
    limit: req.query.limit,
  })

  return sendResponse(res, {
    statusCode: 200,
    message: 'YouTube search completed',
    data: { results },
  })
})

export const getEchoMix = asyncHandler(async (req, res) => {
  const excludeIds = typeof req.query.excludeIds === 'string'
    ? req.query.excludeIds.split(',').map((s) => s.trim()).filter(Boolean)
    : []

  const result = await getEchoMixForUser({
    userId: req.user._id,
    seedTitle: req.query.seedTitle || '',
    seedArtist: req.query.seedArtist || '',
    mood: req.query.mood || '',
    mode: req.query.mode || '',
    excludeYoutubeId: req.query.excludeYoutubeId || '',
    excludeIds,
    refresh: req.query.refresh === '1' || req.query.refresh === 'true',
    limit: req.query.limit,
  })

  return sendResponse(res, {
    statusCode: 200,
    message: 'Echo Mix generated successfully',
    data: result,
  })
})

export const getDailyMixes = asyncHandler(async (req, res) => {
  const result = await getDailyMixesForUser({
    userId: req.user._id,
  })

  return sendResponse(res, {
    statusCode: 200,
    message: 'Daily mixes fetched successfully',
    data: result,
  })
})

export const deleteTrack = asyncHandler(async (req, res) => {
  const result = await deleteYoutubeTrackForUser(req.params.id, req.user._id, req.user.role)

  return sendResponse(res, {
    statusCode: 200,
    message: 'YouTube track deleted successfully',
    data: result,
  })
})
