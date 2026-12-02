import { Playlist } from '../models/Playlist.js'
import { Song } from '../models/Song.js'
import '../models/YoutubeTrack.js'
import { ApiError } from '../utils/ApiError.js'
import { assertValidObjectId, findOwnedDocument } from '../utils/ownership.js'
import { canUserReadSong } from '../utils/songPresenter.js'

const PLAYLIST_POPULATE = [
  {
    path: 'songs',
    populate: [
      { path: 'uploadedBy', select: 'name avatar' },
      { path: 'sharedBy', select: 'name avatar' },
    ],
  },
  'youtubeTracks',
]

const PLAYLIST_OWNERSHIP_OPTS = {
  label: 'Playlist',
  ownerField: 'owner',
  notFoundCode: 'PLAYLIST_NOT_FOUND',
  forbiddenMessage: 'Not authorized to access this playlist',
}

export async function createPlaylist({ ownerId, name, description = '', coverImage = '', isPublic = false }) {
  return Playlist.create({
    name,
    description,
    coverImage,
    isPublic,
    owner: ownerId,
  })
}

export async function listUserPlaylists(ownerId) {
  return Playlist.find({ owner: ownerId }).sort({ createdAt: -1 })
}

export async function getPlaylistByIdForUser(playlistId, userId) {
  return findOwnedDocument(Playlist, playlistId, userId, {
    ...PLAYLIST_OWNERSHIP_OPTS,
    allowPublicRead: true,
    populate: PLAYLIST_POPULATE,
  })
}

export async function updatePlaylistForUser(playlistId, userId, updates) {
  const playlist = await findOwnedDocument(Playlist, playlistId, userId, PLAYLIST_OWNERSHIP_OPTS)
  Object.assign(playlist, updates)
  await playlist.save()
  return playlist
}

export async function deletePlaylistForUser(playlistId, userId) {
  const playlist = await findOwnedDocument(Playlist, playlistId, userId, PLAYLIST_OWNERSHIP_OPTS)
  await playlist.deleteOne()
  return { id: playlist._id.toString() }
}

export async function addSongToPlaylist(playlistId, songId, userId) {
  const playlist = await findOwnedDocument(Playlist, playlistId, userId, PLAYLIST_OWNERSHIP_OPTS)
  assertValidObjectId(songId, 'song')
  const song = await Song.findById(songId)
  if (!song) {
    throw new ApiError(404, 'Song not found', 'SONG_NOT_FOUND')
  }
  if (!canUserReadSong(song, userId)) {
    throw new ApiError(403, 'Not authorized to add this song', 'FORBIDDEN')
  }

  await Playlist.updateOne(
    { _id: playlist._id },
    { $addToSet: { songs: song._id } },
  )

  return Playlist.findById(playlist._id).populate(PLAYLIST_POPULATE)
}

export async function removeSongFromPlaylist(playlistId, songId, userId) {
  const playlist = await findOwnedDocument(Playlist, playlistId, userId, PLAYLIST_OWNERSHIP_OPTS)
  assertValidObjectId(songId, 'song')

  await Playlist.updateOne(
    { _id: playlist._id },
    { $pull: { songs: songId, youtubeTracks: songId } },
  )

  return Playlist.findById(playlist._id).populate(PLAYLIST_POPULATE)
}

export async function addYoutubeTrackToPlaylist(playlistId, trackId, userId) {
  return addSongToPlaylist(playlistId, trackId, userId)
}

export async function removeYoutubeTrackFromPlaylist(playlistId, trackId, userId) {
  return removeSongFromPlaylist(playlistId, trackId, userId)
}
