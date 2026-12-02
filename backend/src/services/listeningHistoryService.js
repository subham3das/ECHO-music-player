import { ListeningHistory } from '../models/ListeningHistory.js'
import { assertValidObjectId } from '../utils/ownership.js'

export async function recordListeningEvent({ userId, songId, durationPlayed = 0 }) {
  assertValidObjectId(songId, 'song')

  return ListeningHistory.create({
    user: userId,
    song: songId,
    playedAt: new Date(),
    durationPlayed: Math.max(0, Number(durationPlayed) || 0),
  })
}

export async function getUserListeningHistory(userId, limit = 50) {
  const safeLimit = Math.min(200, Math.max(1, Number.parseInt(limit, 10) || 50))
  return ListeningHistory.find({ user: userId })
    .sort({ playedAt: -1 })
    .limit(safeLimit)
    .populate('song')
}
