import { getUnifiedLibrary } from '../services/libraryService.js'
import { sendResponse } from '../utils/apiResponse.js'
import { asyncHandler } from '../utils/asyncHandler.js'

export const getLibrary = asyncHandler(async (req, res) => {
  const tracks = await getUnifiedLibrary({
    userId: req.user._id,
    search: req.query.search,
    artist: req.query.artist,
  })

  return sendResponse(res, {
    statusCode: 200,
    message: 'Library fetched successfully',
    data: { tracks },
  })
})
