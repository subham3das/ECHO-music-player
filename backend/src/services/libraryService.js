import { Song } from '../models/Song.js'
import { User } from '../models/User.js'
import { ApiError } from '../utils/ApiError.js'
import { assertValidObjectId } from '../utils/ownership.js'
import { canUserReadSong, getAddedByCountMap, serializeSong } from '../utils/songPresenter.js'

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export async function getUnifiedLibrary({ userId, search, artist, sourceType } = {}) {
  const user = await User.findById(userId).select('librarySongs').lean()
  const libraryIds = user?.librarySongs || []

  if (libraryIds.length === 0) {
    return []
  }

  const filter = { _id: { $in: libraryIds } }

  if (sourceType === 'youtube' || sourceType === 'external') {
    filter.sourceType = { $in: ['youtube', 'external'] }
  } else if (sourceType === 'uploaded' || sourceType === 'upload') {
    filter.sourceType = { $nin: ['youtube', 'external'] }
  }

  if (search?.trim()) {
    const regex = new RegExp(escapeRegex(search.trim()), 'i')
    filter.$or = [{ title: regex }, { artist: regex }, { album: regex }]
  }

  if (artist?.trim()) {
    filter.artist = new RegExp(escapeRegex(artist.trim()), 'i')
  }

  const songs = await Song.find(filter)
    .populate('uploadedBy', 'name avatar')
    .populate('sharedBy', 'name avatar')
    .sort({ createdAt: -1 })

  const countsMap = await getAddedByCountMap(songs.map((song) => song._id))

  return songs.map((song) =>
    serializeSong(song, {
      addedByCount: countsMap.get(song._id.toString()) ?? 1,
      inLibrary: true,
    }),
  )
}

export async function addSongToUserLibrary(userId, songId) {
  assertValidObjectId(songId, 'song')
  const song = await Song.findById(songId)
    .populate('uploadedBy', 'name avatar')
    .populate('sharedBy', 'name avatar')
  if (!song) {
    throw new ApiError(404, 'Song not found', 'SONG_NOT_FOUND')
  }
  if (!canUserReadSong(song, userId)) {
    throw new ApiError(403, 'Not authorized to add this song', 'FORBIDDEN')
  }

  await User.updateOne({ _id: userId }, { $addToSet: { librarySongs: song._id } })
  const countsMap = await getAddedByCountMap([song._id])

  return {
    added: true,
    song: serializeSong(song, {
      addedByCount: countsMap.get(song._id.toString()) ?? 1,
      inLibrary: true,
    }),
  }
}

export async function removeSongFromUserLibrary(userId, songId) {
  assertValidObjectId(songId, 'song')
  await User.updateOne({ _id: userId }, { $pull: { librarySongs: songId } })
  return {
    removed: true,
    songId: songId.toString(),
  }
}
