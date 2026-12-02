import { Favorite } from '../models/Favorite.js'
import { Song } from '../models/Song.js'
import { YoutubeTrack } from '../models/YoutubeTrack.js'
import { ApiError } from '../utils/ApiError.js'
import { assertValidObjectId } from '../utils/ownership.js'
import { canUserReadSong } from '../utils/songPresenter.js'

let indexesVerified = false

async function ensurePartialFavoriteIndexes() {
  if (indexesVerified) return
  try {
    const existing = await Favorite.collection.indexes()
    const legacy = existing.find(
      (idx) => idx.name === 'user_1_song_1' && !idx.partialFilterExpression,
    )
    if (legacy) {
      await Favorite.collection.dropIndex('user_1_song_1')
      await Favorite.syncIndexes()
    }
    indexesVerified = true
  } catch {
    indexesVerified = true
  }
}

export async function addFavoriteForUser(userId, itemId) {
  assertValidObjectId(itemId, 'song')
  await ensurePartialFavoriteIndexes()

  const song = await Song.findById(itemId)
    .populate('uploadedBy', 'name avatar')
    .populate('sharedBy', 'name avatar')
  if (!song) {
    const legacyYoutube = await YoutubeTrack.findById(itemId)
    if (legacyYoutube) {
      return Favorite.findOneAndUpdate(
        { user: userId, youtubeTrack: legacyYoutube._id },
        { $setOnInsert: { user: userId, youtubeTrack: legacyYoutube._id } },
        { upsert: true, new: true },
      ).populate('youtubeTrack')
    }
    throw new ApiError(404, 'Track not found', 'SONG_NOT_FOUND')
  }
  if (!canUserReadSong(song, userId)) {
    throw new ApiError(403, 'Not authorized to favorite this song', 'FORBIDDEN')
  }

  return Favorite.findOneAndUpdate(
    { user: userId, song: song._id },
    { $setOnInsert: { user: userId, song: song._id } },
    { upsert: true, new: true },
  ).populate({
    path: 'song',
    populate: [
      { path: 'uploadedBy', select: 'name avatar' },
      { path: 'sharedBy', select: 'name avatar' },
    ],
  })
}

export async function removeFavoriteForUser(userId, itemId) {
  assertValidObjectId(itemId, 'song')
  await Favorite.findOneAndDelete({
    user: userId,
    $or: [{ song: itemId }, { youtubeTrack: itemId }],
  })
  return { songId: itemId }
}

export async function listUserFavorites(userId) {
  const rows = await Favorite.find({ user: userId })
    .sort({ createdAt: -1 })
    .populate({
      path: 'song',
      populate: [
        { path: 'uploadedBy', select: 'name avatar' },
        { path: 'sharedBy', select: 'name avatar' },
      ],
    })
    .populate('youtubeTrack')

  return rows.filter((row) => Boolean(row.song || row.youtubeTrack))
}
