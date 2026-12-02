import {
  deleteYoutubeTrackForUser,
  getYoutubeImportJobStatus,
  listYoutubeTracksForUser,
  saveYoutubeTrackForUser,
  startYoutubeImportJob,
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
      message: `Imported ${result.addedCount} YouTube ${result.addedCount === 1 ? 'track' : 'tracks'}`,
      data: result,
    })
  }

  return sendResponse(res, {
    statusCode: result.duplicate ? 200 : 201,
    message: result.duplicate ? 'YouTube track already in library' : 'YouTube track downloaded and added to library',
    data: result,
  })
})

export const startImport = asyncHandler(async (req, res) => {
  const job = startYoutubeImportJob({
    userId: req.user._id,
    ...req.body,
  })

  return sendResponse(res, {
    statusCode: 202,
    message: 'YouTube import started',
    data: { job },
  })
})

export const getImportStatus = asyncHandler(async (req, res) => {
  const job = getYoutubeImportJobStatus({
    userId: req.user._id,
    jobId: req.params.jobId,
  })

  return sendResponse(res, {
    statusCode: 200,
    message: 'YouTube import status fetched',
    data: { job },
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

export const deleteTrack = asyncHandler(async (req, res) => {
  const result = await deleteYoutubeTrackForUser(req.params.id, req.user._id)

  return sendResponse(res, {
    statusCode: 200,
    message: 'YouTube link deleted successfully',
    data: result,
  })
})
