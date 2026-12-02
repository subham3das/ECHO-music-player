import {
  addFavoriteForUser,
  listUserFavorites,
  removeFavoriteForUser,
} from '../services/favoriteService.js'
import { sendResponse } from '../utils/apiResponse.js'
import { asyncHandler } from '../utils/asyncHandler.js'

export const addFavorite = asyncHandler(async (req, res) => {
  const favorite = await addFavoriteForUser(req.user._id, req.params.songId)

  return sendResponse(res, {
    statusCode: 201,
    message: 'Song added to favorites',
    data: { favorite },
  })
})

export const removeFavorite = asyncHandler(async (req, res) => {
  const result = await removeFavoriteForUser(req.user._id, req.params.songId)

  return sendResponse(res, {
    statusCode: 200,
    message: 'Song removed from favorites',
    data: result,
  })
})

export const getFavorites = asyncHandler(async (req, res) => {
  const favorites = await listUserFavorites(req.user._id)

  return sendResponse(res, {
    statusCode: 200,
    message: 'Favorites fetched successfully',
    data: { favorites },
  })
})
