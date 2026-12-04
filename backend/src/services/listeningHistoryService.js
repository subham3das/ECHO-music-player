import { ListeningHistory } from '../models/ListeningHistory.js'
import { assertValidObjectId } from '../utils/ownership.js'

export async function recordListeningEvent({ userId, songId, durationPlayed = 0, progressSec = 0 }) {
  assertValidObjectId(songId, 'song')

  return ListeningHistory.create({
    user: userId,
    song: songId,
    playedAt: new Date(),
    durationPlayed: Math.max(0, Number(durationPlayed) || 0),
    progressSec: Math.max(0, Number(progressSec) || 0),
  })
}

export async function updateListeningProgress({ userId, songId, progressSec = 0 }) {
  assertValidObjectId(songId, 'song')
  const safeProgress = Math.max(0, Math.round(Number(progressSec) || 0))

  const latest = await ListeningHistory.findOneAndUpdate(
    { user: userId, song: songId },
    {
      $set: {
        progressSec: safeProgress,
        durationPlayed: safeProgress,
        playedAt: new Date(),
      },
    },
    { sort: { playedAt: -1 }, new: true },
  )

  if (latest) return latest

  return ListeningHistory.create({
    user: userId,
    song: songId,
    playedAt: new Date(),
    durationPlayed: safeProgress,
    progressSec: safeProgress,
  })
}

export async function getUserListeningHistory(userId, limit = 50) {
  const safeLimit = Math.min(200, Math.max(1, Number.parseInt(limit, 10) || 50))
  return ListeningHistory.find({ user: userId })
    .sort({ playedAt: -1 })
    .limit(safeLimit)
    .populate('song')
}
