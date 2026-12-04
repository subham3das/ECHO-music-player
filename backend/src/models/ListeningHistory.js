import mongoose from 'mongoose'

const listeningHistorySchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  song: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Song',
    required: true,
  },
  playedAt: {
    type: Date,
    default: Date.now,
  },
  durationPlayed: {
    type: Number,
    default: 0,
    min: 0,
  },
  progressSec: {
    type: Number,
    default: 0,
    min: 0,
  },
})

listeningHistorySchema.index({ user: 1, playedAt: -1 })

export const ListeningHistory = mongoose.model('ListeningHistory', listeningHistorySchema)
