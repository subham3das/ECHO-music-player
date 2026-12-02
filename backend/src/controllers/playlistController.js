import {
  addSongToPlaylist,
  addYoutubeTrackToPlaylist,
  createPlaylist,
  deletePlaylistForUser,
  getPlaylistByIdForUser,
  listUserPlaylists,
  removeSongFromPlaylist,
  removeYoutubeTrackFromPlaylist,
  updatePlaylistForUser,
} from '../services/playlistService.js'
import { sendResponse } from '../utils/apiResponse.js'
import { asyncHandler } from '../utils/asyncHandler.js'

export const create = asyncHandler(async (req, res) => {
  const playlist = await createPlaylist({
    ownerId: req.user._id,
    ...req.body,
  })

  return sendResponse(res, {
    statusCode: 201,
    message: 'Playlist created successfully',
    data: { playlist },
  })
})

export const getAll = asyncHandler(async (req, res) => {
  const playlists = await listUserPlaylists(req.user._id)

  return sendResponse(res, {
    statusCode: 200,
    message: 'Playlists fetched successfully',
    data: { playlists },
  })
})

export const getById = asyncHandler(async (req, res) => {
  const playlist = await getPlaylistByIdForUser(req.params.id, req.user._id)

  return sendResponse(res, {
    statusCode: 200,
    message: 'Playlist fetched successfully',
    data: { playlist },
  })
})

export const update = asyncHandler(async (req, res) => {
  const playlist = await updatePlaylistForUser(req.params.id, req.user._id, req.body)

  return sendResponse(res, {
    statusCode: 200,
    message: 'Playlist updated successfully',
    data: { playlist },
  })
})

export const remove = asyncHandler(async (req, res) => {
  const result = await deletePlaylistForUser(req.params.id, req.user._id)

  return sendResponse(res, {
    statusCode: 200,
    message: 'Playlist deleted successfully',
    data: result,
  })
})

export const addSong = asyncHandler(async (req, res) => {
  const playlist = await addSongToPlaylist(req.params.id, req.params.songId, req.user._id)

  return sendResponse(res, {
    statusCode: 200,
    message: 'Song added to playlist',
    data: { playlist },
  })
})

export const removeSong = asyncHandler(async (req, res) => {
  const playlist = await removeSongFromPlaylist(req.params.id, req.params.songId, req.user._id)

  return sendResponse(res, {
    statusCode: 200,
    message: 'Song removed from playlist',
    data: { playlist },
  })
})

export const addYoutubeTrack = asyncHandler(async (req, res) => {
  const playlist = await addYoutubeTrackToPlaylist(
    req.params.id,
    req.params.trackId,
    req.user._id,
  )

  return sendResponse(res, {
    statusCode: 200,
    message: 'YouTube track added to playlist',
    data: { playlist },
  })
})

export const removeYoutubeTrack = asyncHandler(async (req, res) => {
  const playlist = await removeYoutubeTrackFromPlaylist(
    req.params.id,
    req.params.trackId,
    req.user._id,
  )

  return sendResponse(res, {
    statusCode: 200,
    message: 'YouTube track removed from playlist',
    data: { playlist },
  })
})
