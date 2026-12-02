import { Favorite } from '../models/Favorite.js'
import { Song } from '../models/Song.js'
import { YoutubeTrack } from '../models/YoutubeTrack.js'
import { ApiError } from '../utils/ApiError.js'
import { assertValidObjectId } from '../utils/ownership.js'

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
    // Ignore if collection does not exist yet
    indexesVerified = true
  }
}

export async function addFavoriteForUser(userId, itemId) {
  assertValidObjectId(itemId, 'song')
  await ensurePartialFavoriteIndexes()

  const song = await Song.findById(itemId)
  if (song) {
    if (song.uploadedBy.toString() !== userId.toString()) {
      throw new ApiError(403, 'Not authorized to favorite this song', 'FORBIDDEN')
    }
    return Favorite.findOneAndUpdate(
      { user: userId, song: song._id },
      { $setOnInsert: { user: userId, song: song._id } },
      { upsert: true, new: true },
    ).populate('song')
  }

  const youtubeTrack = await YoutubeTrack.findById(itemId)
  if (youtubeTrack) {
    if (youtubeTrack.addedBy.toString() !== userId.toString()) {
      throw new ApiError(403, 'Not authorized to favorite this track', 'FORBIDDEN')
    }
    return Favorite.findOneAndUpdate(
      { user: userId, youtubeTrack: youtubeTrack._id },
      { $setOnInsert: { user: userId, youtubeTrack: youtubeTrack._id } },
      { upsert: true, new: true },
    ).populate('youtubeTrack')
  }

  throw new ApiError(404, 'Track not found', 'SONG_NOT_FOUND')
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
    .populate('song')
    .populate('youtubeTrack')

  return rows.filter((row) => Boolean(row.song || row.youtubeTrack))
}
