import { Playlist } from '../models/Playlist.js'
import { Song } from '../models/Song.js'
import { YoutubeTrack } from '../models/YoutubeTrack.js'
import { findOwnedDocument } from '../utils/ownership.js'

const PLAYLIST_POPULATE = ['songs', 'youtubeTracks']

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
  const song = await findOwnedDocument(Song, songId, userId, {
    label: 'Song',
    ownerField: 'uploadedBy',
    notFoundCode: 'SONG_NOT_FOUND',
    forbiddenMessage: 'Not authorized to add this song',
  })

  await Playlist.updateOne(
    { _id: playlist._id },
    { $addToSet: { songs: song._id } },
  )

  return Playlist.findById(playlist._id).populate(PLAYLIST_POPULATE)
}

export async function removeSongFromPlaylist(playlistId, songId, userId) {
  const playlist = await findOwnedDocument(Playlist, playlistId, userId, PLAYLIST_OWNERSHIP_OPTS)
  await findOwnedDocument(Song, songId, userId, {
    label: 'Song',
    ownerField: 'uploadedBy',
    notFoundCode: 'SONG_NOT_FOUND',
    forbiddenMessage: 'Not authorized to modify this song',
  })

  await Playlist.updateOne(
    { _id: playlist._id },
    { $pull: { songs: songId } },
  )

  return Playlist.findById(playlist._id).populate(PLAYLIST_POPULATE)
}

export async function addYoutubeTrackToPlaylist(playlistId, trackId, userId) {
  const playlist = await findOwnedDocument(Playlist, playlistId, userId, PLAYLIST_OWNERSHIP_OPTS)
  const track = await findOwnedDocument(YoutubeTrack, trackId, userId, {
    label: 'YouTube track',
    ownerField: 'addedBy',
    notFoundCode: 'YOUTUBE_TRACK_NOT_FOUND',
    forbiddenMessage: 'Not authorized to add this YouTube track',
  })

  await Playlist.updateOne(
    { _id: playlist._id },
    { $addToSet: { youtubeTracks: track._id } },
  )

  return Playlist.findById(playlist._id).populate(PLAYLIST_POPULATE)
}

export async function removeYoutubeTrackFromPlaylist(playlistId, trackId, userId) {
  const playlist = await findOwnedDocument(Playlist, playlistId, userId, PLAYLIST_OWNERSHIP_OPTS)
  await findOwnedDocument(YoutubeTrack, trackId, userId, {
    label: 'YouTube track',
    ownerField: 'addedBy',
    notFoundCode: 'YOUTUBE_TRACK_NOT_FOUND',
    forbiddenMessage: 'Not authorized to modify this YouTube track',
  })

  await Playlist.updateOne(
    { _id: playlist._id },
    { $pull: { youtubeTracks: trackId } },
  )

  return Playlist.findById(playlist._id).populate(PLAYLIST_POPULATE)
}
