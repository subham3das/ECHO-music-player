import {
  addSongToUserLibrary,
  getUnifiedLibrary,
  removeSongFromUserLibrary,
} from '../services/libraryService.js'
import { sendResponse } from '../utils/apiResponse.js'
import { asyncHandler } from '../utils/asyncHandler.js'

export const getLibrary = asyncHandler(async (req, res) => {
  const tracks = await getUnifiedLibrary({
    userId: req.user._id,
    search: req.query.search,
    artist: req.query.artist,
    sourceType: req.query.sourceType,
  })

  return sendResponse(res, {
    statusCode: 200,
    message: 'Library fetched successfully',
    data: { tracks },
  })
})

export const addLibrarySong = asyncHandler(async (req, res) => {
  const result = await addSongToUserLibrary(req.user._id, req.params.songId)

  return sendResponse(res, {
    statusCode: 200,
    message: 'Added to library',
    data: result,
  })
})

export const removeLibrarySong = asyncHandler(async (req, res) => {
  const result = await removeSongFromUserLibrary(req.user._id, req.params.songId)

  return sendResponse(res, {
    statusCode: 200,
    message: 'Removed from library',
    data: result,
  })
})
